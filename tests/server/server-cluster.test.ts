/**
 * Three real servers on real ports, sharing one Valkey or Redis server, spoken to with real
 * WebSocket clients: what the settings and the wiring add around the backplane. Rooms and the
 * routing between processes are covered by cluster-redis.test.ts; this is about the server around
 * them: `/readyz` while the store is out of reach, the metrics, and a process that stops.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createServerApp, type ServerApp } from "../../apps/server/src/app";
import { loadConfig, type ServerConfig } from "../../apps/server/src/config";
import type { Janitor } from "../../apps/server/src/janitor";
import {
  freshPrefix,
  startStore,
  storeIsInstalled,
  stores,
  until,
  type Store,
} from "../helpers/store";
import { Client } from "../helpers/ws-client";

for (const kind of storeIsInstalled ? stores : []) {
  describe(`servers sharing rooms through ${kind.name}`, () => {
    let store: Store;
    beforeAll(async () => {
      store = await startStore(kind);
    }, 30_000);
    afterAll(async () => {
      await store.stop();
    });

    const apps: ServerApp[] = [];
    const clients: Client[] = [];
    afterEach(async () => {
      for (const client of clients.splice(0)) client.close();
      for (const app of apps.splice(0)) await app.shutdown().catch(() => {});
    });

    const configFor = (
      prefix: string,
      podId: string,
      over: Partial<ServerConfig> = {},
    ): ServerConfig => {
      const loaded = loadConfig({
        LOG_LEVEL: "silent",
        PORT: "0",
        BACKPLANE: "redis",
        REDIS_URL: store.url,
        REDIS_KEY_PREFIX: prefix,
        POD_ID: podId,
        METRICS: "on",
      });
      expect(loaded.problems).toEqual([]);
      return { ...loaded.config, seatGraceMs: 400, heartbeatMs: 60_000, statsLogMs: 0, ...over };
    };

    async function start(
      prefix: string,
      podId: string,
      over: Partial<ServerConfig> = {},
    ): Promise<{ app: ServerApp; port: number }> {
      const app = await createServerApp(configFor(prefix, podId, over));
      apps.push(app);
      await app.backplane?.ready(10_000);
      return { app, port: await app.listen() };
    }

    /** A public room, so that it shows in the list. */
    async function createPublic(client: Client, room: string, id: string) {
      client.send({
        t: "create",
        rid: 1,
        room,
        name: id,
        settings: { seed: 7 },
        password: "",
        visibility: "public",
      });
      return client.take("created");
    }

    async function connect(port: number, id: string): Promise<Client> {
      const client = await Client.open(port);
      clients.push(client);
      await client.hello(id);
      return client;
    }

    const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

    const ready = async (
      port: number,
    ): Promise<{ status: number; body: Record<string, unknown> }> => {
      const response = await fetch(`http://127.0.0.1:${port}/readyz`);
      return { status: response.status, body: (await response.json()) as Record<string, unknown> };
    };

    it("lets a page on one server join the room of another, and the third lists it", async () => {
      const prefix = freshPrefix();
      const one = await start(prefix, "pod-1");
      const two = await start(prefix, "pod-2");
      const three = await start(prefix, "pod-3");

      const host = await connect(one.port, "HOST");
      await createPublic(host, "ROOM1", "HOST");
      const guest = await connect(two.port, "GUEST");
      const joined = await guest.join("room1");
      expect(joined).toMatchObject({ room: "ROOM1", host: "HOST", isHost: false });

      guest.send({ t: "ev", event: "garbage", payload: 3 });
      expect(await host.take("ev", (m) => m["from"] === "GUEST")).toMatchObject({ payload: 3 });
      host.send({ t: "ev", event: "garbage", payload: 5 });
      expect(await guest.take("ev", (m) => m["from"] === "HOST")).toMatchObject({ payload: 5 });

      const watcher = await connect(three.port, "WATCH");
      watcher.send({ t: "list", rid: 9 });
      const listed = await watcher.take("rooms");
      expect(listed["rooms"]).toEqual([
        expect.objectContaining({ code: "ROOM1", host: "HOST", players: 2 }),
      ]);

      expect(two.app.links()).toEqual({ remote: 1, attached: 0 });
      expect(one.app.links()).toEqual({ remote: 0, attached: 1 });
    });

    it("ends the first connection of a player who connects to another server", async () => {
      const prefix = freshPrefix();
      const one = await start(prefix, "pod-1");
      const two = await start(prefix, "pod-2");
      const first = await connect(one.port, "SAME");
      await connect(two.port, "SAME");
      await first.closedWith(5000);
    });

    it("reports the shared store in the metrics", async () => {
      const prefix = freshPrefix();
      const one = await start(prefix, "pod-1");
      const two = await start(prefix, "pod-2");
      const host = await connect(one.port, "HOST");
      await host.create("ROOM1", "HOST");
      const guest = await connect(two.port, "GUEST");
      await guest.join("room1");
      const text = await (await fetch(`http://127.0.0.1:${two.port}/metrics`)).text();
      expect(text).toMatch(/^tetrizz_backplane_up 1$/m);
      expect(text).toMatch(/^tetrizz_room_links\{kind="remote"\} 1$/m);
      const owner = await (await fetch(`http://127.0.0.1:${one.port}/metrics`)).text();
      expect(owner).toMatch(/^tetrizz_backplane_rooms_held 1$/m);
      expect(owner).toMatch(/^tetrizz_room_links\{kind="attached"\} 1$/m);
    });

    it("is not ready while the store is out of reach, and is again when it is back", async () => {
      const prefix = freshPrefix();
      const one = await start(prefix, "pod-1");
      expect(await ready(one.port)).toEqual({ status: 200, body: { status: "ready" } });
      await store.kill();
      try {
        await until(async () => (await ready(one.port)).status === 503, 10_000);
        expect((await ready(one.port)).body).toEqual({ status: "backplane-down" });
        // The process itself is alive: it only leaves the Service.
        expect((await fetch(`http://127.0.0.1:${one.port}/healthz`)).status).toBe(200);
      } finally {
        await store.start();
      }
      await until(async () => (await ready(one.port)).status === 200, 15_000);
    }, 40_000);

    it("takes over the rooms of a process that crashed, by itself, and lets its players back in", async () => {
      const prefix = freshPrefix();
      // A short heartbeat and a short look, so that a crash is noticed within the test.
      const fast = { podTtlMs: 1200, failoverSweepMs: 300 };
      const startFast = async (podId: string) => {
        const app = await createServerApp(configFor(prefix, podId, fast));
        apps.push(app);
        await app.backplane?.ready(10_000);
        return { app, port: await app.listen() };
      };
      const one = await startFast("pod-1");
      const two = await startFast("pod-2");
      const three = await startFast("pod-3");

      const host = await connect(one.port, "HOST");
      await createPublic(host, "ROOM1", "HOST");
      const guest = await connect(two.port, "GUEST");
      await guest.join("room1");

      // The process dies without a word: its heartbeat stops and its connections are cut.
      one.app.backplane?.crash();
      host.close();
      // Whichever of the others looks first takes the room; nobody has to be asked.
      await until(async () => {
        const found = await two.app.backplane?.findRoom("ROOM1");
        return found?.owner === "pod-2" || found?.owner === "pod-3";
      }, 15_000);
      const adopted = (await two.app.backplane?.findRoom("ROOM1"))?.owner;
      const owner = adopted === "pod-2" ? two : three;
      expect(owner.app.stats().rooms).toBe(1);

      // The pages connect to another server and get their seats back, the host's role included.
      const host2 = await connect(three.port, "HOST");
      expect(await host2.join("room1")).toMatchObject({
        room: "ROOM1",
        host: "HOST",
        isHost: true,
      });
      const guest2 = await connect(three.port, "GUEST");
      expect(await guest2.join("room1")).toMatchObject({ room: "ROOM1", isHost: false });
      host2.send({ t: "ev", event: "garbage", payload: 8 });
      expect(await guest2.take("ev", (m) => m["from"] === "HOST")).toMatchObject({ payload: 8 });

      const text = await (await fetch(`http://127.0.0.1:${owner.port}/metrics`)).text();
      expect(text).toMatch(/^tetrizz_rooms_adopted_total 1$/m);
      const other = owner === two ? three : two;
      const otherText = await (await fetch(`http://127.0.0.1:${other.port}/metrics`)).text();
      expect(otherText).toMatch(/^tetrizz_rooms_adopted_total 0$/m);
    }, 60_000);

    it("takes its rooms out of the directory first when it stops with the hand-over off, and ends the pages that were routed to it", async () => {
      const prefix = freshPrefix();
      const off = { handoverOnStop: false };
      const one = await start(prefix, "pod-1", off);
      const two = await start(prefix, "pod-2", off);
      const three = await start(prefix, "pod-3", off);
      const host = await connect(one.port, "HOST");
      await host.create("ROOM1", "HOST");
      const guest = await connect(two.port, "GUEST");
      await guest.join("room1");

      await one.app.shutdown();
      await guest.closedWith(5000);

      const late = await connect(three.port, "LATE");
      late.send({ t: "join", rid: 3, room: "room1", name: "LATE", password: "" });
      expect(await late.take("refused")).toMatchObject({ reason: "not-found" });
      // Its code is free for anyone.
      const again = await connect(two.port, "AGAIN");
      expect(await again.create("ROOM1", "AGAIN")).toMatchObject({ room: "ROOM1" });
    }, 20_000);

    it("leaves its rooms for the others when it stops, and its players take their seats again on another server", async () => {
      const prefix = freshPrefix();
      // The heartbeat is a long one and the look is a rare one: none of the following waits for them.
      const slow = { podTtlMs: 30_000, failoverSweepMs: 60_000, seatGraceMs: 5000 };
      const one = await start(prefix, "pod-1", slow);
      const two = await start(prefix, "pod-2", slow);
      const three = await start(prefix, "pod-3", slow);
      const host = await connect(one.port, "HOST");
      await createPublic(host, "ROOM1", "HOST");
      const guest = await connect(two.port, "GUEST");
      await guest.join("room1");

      await one.app.shutdown();
      // Both pages are told their server is going; the room is not ended.
      await host.closedWith(5000);
      await guest.closedWith(5000);
      expect(await three.app.backplane?.findRoom("ROOM1")).toMatchObject({ owner: "pod-1" });

      // The first page to come back takes the room over (nobody looked, nobody waited) and sits
      // in its old seat as host; the second finds it where the first took it.
      const host2 = await connect(three.port, "HOST");
      expect(await host2.join("room1")).toMatchObject({
        room: "ROOM1",
        host: "HOST",
        isHost: true,
      });
      const guest2 = await connect(two.port, "GUEST");
      expect(await guest2.join("room1")).toMatchObject({ room: "ROOM1", isHost: false });
      host2.send({ t: "ev", event: "garbage", payload: 4 });
      expect(await guest2.take("ev", (m) => m["from"] === "HOST")).toMatchObject({ payload: 4 });
      expect(await two.app.backplane?.findRoom("ROOM1")).toMatchObject({ owner: "pod-3" });

      const text = await (await fetch(`http://127.0.0.1:${three.port}/metrics`)).text();
      expect(text).toMatch(/^tetrizz_rooms_adopted_total 1$/m);
    }, 30_000);

    it("lets the others find the rooms of a stopped server by their own look, with nobody joining", async () => {
      const prefix = freshPrefix();
      const fast = { podTtlMs: 30_000, failoverSweepMs: 300, seatGraceMs: 5000 };
      const one = await start(prefix, "pod-1", fast);
      const two = await start(prefix, "pod-2", fast);
      const host = await connect(one.port, "HOST");
      await createPublic(host, "ROOM1", "HOST");

      await one.app.shutdown();
      // Not 30 seconds for the heartbeat to run out: it was taken away.
      await until(
        async () => (await two.app.backplane?.findRoom("ROOM1"))?.owner === "pod-2",
        5000,
      );
      expect(two.app.stats().rooms).toBe(1);

      const host2 = await connect(two.port, "HOST");
      expect(await host2.join("room1")).toMatchObject({
        room: "ROOM1",
        host: "HOST",
        isHost: true,
      });
    }, 20_000);

    it("lets a lone server's rooms live through a restart, taken over by the next process", async () => {
      const prefix = freshPrefix();
      const fast = { podTtlMs: 30_000, failoverSweepMs: 300, seatGraceMs: 5000 };
      const first = await start(prefix, "pod-old", fast);
      const host = await connect(first.port, "HOST");
      await host.create("ROOM1", "HOST");
      await first.app.shutdown();
      await host.closedWith(5000);

      const next = await start(prefix, "pod-new", fast);
      await until(
        async () => (await next.app.backplane?.findRoom("ROOM1"))?.owner === "pod-new",
        5000,
      );
      const again = await connect(next.port, "HOST");
      expect(await again.join("room1")).toMatchObject({
        room: "ROOM1",
        host: "HOST",
        isHost: true,
      });
    }, 20_000);

    describe("the jobs that run on one server at a time", () => {
      const jobs = {
        enabled: true,
        liveMs: 200,
        settleMs: 400,
        lookbackDays: 1,
        purgeBatch: 100,
        catchUpDays: 1,
        startDelayMs: 0,
      };
      /** Each server has its own in-memory database; what they share is the store. */
      const withJobs = (over: Partial<ServerConfig> = {}): Partial<ServerConfig> => ({
        database: { driver: "sqlite", path: ":memory:" },
        janitor: jobs,
        leaseTtlMs: 1_500,
        ...over,
      });
      const runs = (janitor: Janitor | null): number => {
        const status = janitor?.status();
        return status ? status.jobs.live.ok + status.jobs.settle.ok + status.jobs.live.failed : 0;
      };
      const metricsOf = async (port: number): Promise<string> =>
        (await fetch(`http://127.0.0.1:${port}/metrics`)).text();

      async function three(over: Partial<ServerConfig> = {}) {
        const prefix = freshPrefix();
        const pods = [
          await start(prefix, "pod-1", withJobs(over)),
          await start(prefix, "pod-2", withJobs(over)),
          await start(prefix, "pod-3", withJobs(over)),
        ];
        const holders = () => pods.filter((p) => p.app.janitorLease?.held());
        return { pods, holders };
      }

      it("runs the janitor on one of three servers, and on the next one when that one stops", async () => {
        // Timers of a minute: what runs sooner than that is the first scheduled run or a take-over.
        const { pods, holders } = await three({
          janitor: { ...jobs, liveMs: 60_000, settleMs: 60_000 },
        });
        await until(() => holders().length === 1, 8_000);
        const first = holders()[0]!;
        await until(() => runs(first.app.janitor) >= 2, 8_000);
        await pause(300);
        for (const p of pods) if (p !== first) expect(runs(p.app.janitor)).toBe(0);

        await first.app.shutdown();
        const rest = pods.filter((p) => p !== first);
        // The lease was given back, so the next one takes it without waiting for it to run out.
        await until(() => rest.filter((p) => p.app.janitorLease?.held()).length === 1, 4_000);
        const second = rest.find((p) => p.app.janitorLease?.held())!;
        // It runs both passes as soon as it takes over, not at its next timer.
        await until(() => runs(second.app.janitor) >= 2, 4_000);
        const other = rest.find((p) => p !== second)!;
        expect(runs(other.app.janitor)).toBe(0);
        expect(first.app.janitorLease?.held()).toBe(false);
      }, 40_000);

      it("moves the jobs on when the holder crashes, and never has two holders at once", async () => {
        const { pods, holders } = await three();
        await until(() => holders().length === 1, 8_000);
        const first = holders()[0]!;
        let overlap = false;
        const watch = setInterval(() => {
          if (holders().length > 1) overlap = true;
        }, 5);
        try {
          first.app.backplane?.crash();
          const rest = pods.filter((p) => p !== first);
          await until(() => rest.filter((p) => p.app.janitorLease?.held()).length === 1, 10_000);
          // The crashed one counts the loss at its own next attempt, up to a third of the lifetime later.
          await until(() => first.app.janitorLease?.stats().lost === 1, 5_000);
          await pause(300);
        } finally {
          clearInterval(watch);
        }
        expect(overlap).toBe(false);
        expect(first.app.janitorLease?.held()).toBe(false);
        expect(first.app.janitorLease?.stats()).toMatchObject({ acquired: 1, lost: 1 });
      }, 40_000);

      it("shows in /metrics which server holds the lease", async () => {
        const { pods, holders } = await three();
        await until(() => holders().length === 1, 8_000);
        const first = holders()[0]!;
        const mine = await metricsOf(first.port);
        expect(mine).toContain('tetrizz_lease_held{lease="janitor"} 1');
        expect(mine).toContain('tetrizz_lease_acquired_total{lease="janitor"} 1');
        for (const p of pods.filter((x) => x !== first)) {
          const text = await metricsOf(p.port);
          expect(text).toContain('tetrizz_lease_held{lease="janitor"} 0');
          expect(text).toContain('tetrizz_lease_acquired_total{lease="janitor"} 0');
        }
      }, 30_000);

      it("sends the owner one digest, whichever of the three servers looks first", async () => {
        const prefix = freshPrefix();
        const sent: string[] = [];
        const send = (async (_url: unknown, init?: { body?: unknown }) => {
          sent.push(String(init?.body ?? ""));
          return new Response("{}", { status: 200 });
        }) as unknown as typeof fetch;
        // The servers start before the digest hour (one that starts after it skips that day's digest).
        const time = { now: Date.parse("2026-11-16T06:30:00Z") };
        const notify = {
          ...configFor(prefix, "x").notify,
          telegram: { token: "123456:ABCDEFGHIJKLMNOPQRSTUVWXYZ", chatId: "42" },
          digestHourUtc: 7,
        };
        const open = async (id: string, clock: { now: number }): Promise<ServerApp> => {
          const app = await createServerApp(configFor(prefix, id, withJobs({ notify })), {
            fetch: send,
            clock: () => clock.now,
          });
          apps.push(app);
          await app.backplane?.ready(10_000);
          await app.listen();
          return app;
        };
        const pods: ServerApp[] = [];
        for (const id of ["pod-1", "pod-2", "pod-3"]) pods.push(await open(id, time));
        const lateTime = { now: Date.parse("2026-11-16T06:40:00Z") };
        const late = await open("pod-4", lateTime);
        time.now = Date.parse("2026-11-16T07:01:00Z");
        await Promise.all(pods.map((app) => app.alerts.checkDigest()));
        await Promise.all(pods.map((app) => app.alerts.checkDigest()));
        await Promise.all(pods.map((app) => app.notifier.idle()));
        expect(sent.filter((body) => body.includes("daily digest for 2026-11-15"))).toHaveLength(1);
        // The message says which process it is from, and that the last figures are that one's only.
        const digest = sent.find((body) => body.includes("daily digest for 2026-11-15"))!;
        expect(digest).toMatch(/TetriZZ server \(pod-[123]\): daily digest/);
        expect(digest).toContain("Right now on this process:");
        // A fourth server, up since before the hour, finds the day claimed and sends nothing.
        lateTime.now = Date.parse("2026-11-16T07:06:00Z");
        await late.alerts.checkDigest();
        await late.notifier.idle();
        expect(sent.filter((body) => body.includes("daily digest"))).toHaveLength(1);
      }, 30_000);

      it("has no lease on a server that is alone, or one without a database", async () => {
        const prefix = freshPrefix();
        const noDb = await start(prefix, "pod-1");
        expect(noDb.app.janitorLease).toBeNull();
        const alone = await createServerApp(
          loadConfig({
            LOG_LEVEL: "silent",
            PORT: "0",
            DB_DRIVER: "sqlite",
            SQLITE_PATH: ":memory:",
          }).config,
        );
        apps.push(alone);
        expect(alone.janitor).not.toBeNull();
        expect(alone.janitorLease).toBeNull();
      }, 20_000);
    });
  });
}
