/**
 * Three built servers as real processes, sharing one Valkey or Redis server (and one PostgreSQL
 * when `TEST_POSTGRES_URL` is set), as `deploy/compose/compose.cluster.yaml` runs them: they start together,
 * one is stopped with SIGTERM or killed with SIGKILL, and the players carry on at the others.
 * What the room model and the backplane do is covered in-process (cluster-redis.test.ts,
 * server-cluster.test.ts); this is about the program as it is run.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { buildServer, startServer, type ServerProcess } from "../helpers/server-process";
import {
  freshPrefix,
  startStore,
  storeIsInstalled,
  storeIsRequired,
  stores,
  until,
  type Store,
} from "../helpers/store";
import { Client, type Msg } from "../helpers/ws-client";

const postgresUrl = process.env["TEST_POSTGRES_URL"];
const root = fileURLToPath(new URL("../..", import.meta.url));
const outDir = join(root, "node_modules/.cache", `tetrizz-server-${process.pid}`);
const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe("real server processes sharing a store", () => {
  it.runIf(storeIsRequired)("has a store to run against", () => {
    expect(storeIsInstalled).toBe(true);
  });
});

for (const kind of storeIsInstalled ? stores : []) {
  describe(`real server processes sharing ${kind.name}`, () => {
    let bundle: string;
    let store: Store;
    const servers: ServerProcess[] = [];
    const clients: Client[] = [];
    const cleanups: Array<() => Promise<void> | void> = [];

    beforeAll(async () => {
      bundle = await buildServer(outDir);
      store = await startStore(kind, { password: "a pass:word@/1" });
    }, 90_000);
    afterEach(async () => {
      for (const client of clients.splice(0)) client.close();
      await Promise.all(servers.splice(0).map((server) => server.kill()));
      for (const cleanup of cleanups.splice(0)) await cleanup();
    });
    afterAll(async () => {
      await store?.stop();
      rmSync(outDir, { recursive: true, force: true });
    });

    /** The settings the processes of one cluster share; the same names the compose file sets. */
    function settings(): Record<string, string> {
      const shared: Record<string, string> = {
        BACKPLANE: "redis",
        REDIS_URL: store.url,
        REDIS_KEY_PREFIX: freshPrefix(),
        METRICS: "on",
        STATS_LOG_SECONDS: "0",
        SEAT_GRACE_SECONDS: "20",
        SHUTDOWN_GRACE_SECONDS: "2",
        // Short, so that a crash is noticed within a test.
        POD_TTL_SECONDS: "3",
        FAILOVER_SWEEP_SECONDS: "1",
        LEASE_SECONDS: "3",
        JANITOR_LIVE_SECONDS: "5",
      };
      if (postgresUrl) {
        const schema = `cluster_${process.pid}_${Date.now().toString(36)}`;
        cleanups.push(async () => {
          const client = new pg.Client({ connectionString: postgresUrl });
          await client.connect();
          await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
          await client.end();
        });
        return { ...shared, DB_DRIVER: "postgres", DATABASE_URL: postgresUrl, DB_SCHEMA: schema };
      }
      const dir = mkdtempSync(join(tmpdir(), "tetrizz-cluster-db-"));
      cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
      return { ...shared, DB_DRIVER: "sqlite", SQLITE_PATH: join(dir, "tetrizz.db") };
    }

    async function start(env: Record<string, string>): Promise<ServerProcess> {
      const server = await startServer(bundle, env);
      servers.push(server);
      await until(async () => (await server.readyStatus()) === 200, 15_000);
      return server;
    }

    /**
     * Three processes on an empty database. With PostgreSQL they start at the same moment, as
     * containers do, so all of them try to set the schema up. SQLite is not for several processes
     * (the file stands in for a shared database here), so the first one makes it alone.
     */
    async function three(env = settings()): Promise<[ServerProcess, ServerProcess, ServerProcess]> {
      if (postgresUrl) return Promise.all([start(env), start(env), start(env)]);
      const first = await start(env);
      return [first, await start(env), await start(env)];
    }

    async function connect(server: ServerProcess, id: string): Promise<Client> {
      const client = await Client.open(server.port);
      clients.push(client);
      await client.hello(id);
      return client;
    }

    async function createPublic(client: Client, room: string, id: string): Promise<void> {
      client.send({
        t: "create",
        rid: 1,
        room,
        name: id,
        settings: { seed: 7 },
        password: "",
        visibility: "public",
      });
      await client.take("created");
    }

    /** Joins under the player's own name, as the page does when it takes its seat again. */
    async function sitDown(client: Client, id: string): Promise<Msg> {
      client.send({ t: "join", rid: 2, room: "room1", name: id, password: "" });
      return client.take("joined");
    }

    /**
     * What the page does after a lost socket: join again until it has its seat. Silence and a
     * closed socket mean "try again"; a refusal would end its attempts, so none may be given while
     * the dead process's heartbeat still runs and its room cannot be taken yet.
     */
    async function rejoin(server: ServerProcess, id: string): Promise<[Client, Msg]> {
      const end = Date.now() + 20_000;
      while (Date.now() < end) {
        const client = await connect(server, id);
        client.send({ t: "join", rid: 2, room: "room1", name: id, password: "" });
        const answered = () =>
          client.messages.find((m) => m.t === "joined" || m.t === "refused") ?? client.closed;
        const answer = await client.until(() => answered() ?? undefined, 8000).catch(() => null);
        if (answer && "t" in answer) {
          expect(answer).toMatchObject({ t: "joined" });
          return [client, answer];
        }
        client.close();
        await pause(500);
      }
      throw new Error(`${id} did not get its seat back in time`);
    }

    /** The public room list as one process answers it. */
    async function listed(server: ServerProcess, id: string): Promise<unknown> {
      const viewer = await connect(server, id);
      viewer.send({ t: "list", rid: 9 });
      const rooms = (await viewer.take("rooms"))["rooms"];
      viewer.close();
      return rooms;
    }

    async function relay(from: Client, to: Client, fromId: string, payload: number): Promise<void> {
      from.send({ t: "ev", event: "garbage", payload });
      const got = await to.take("ev", (m: Msg) => m["from"] === fromId);
      expect(got["payload"]).toBe(payload);
    }

    /** A room on the first process with its host there and a guest on the second. */
    async function roomAcross(a: ServerProcess, b: ServerProcess) {
      const host = await connect(a, "HOST");
      await createPublic(host, "ROOM1", "HOST");
      const guest = await connect(b, "GUEST");
      expect(await sitDown(guest, "GUEST")).toMatchObject({ room: "ROOM1", isHost: false });
      await relay(host, guest, "HOST", 1);
      await relay(guest, host, "GUEST", 2);
      return { host, guest };
    }

    const oneRoomOfTwo = [expect.objectContaining({ code: "ROOM1", host: "HOST", players: 2 })];

    it("starts three processes on an empty database and gives the jobs to exactly one", async () => {
      const pods = await three();
      const held = () => Promise.all(pods.map((pod) => pod.metric("tetrizz_lease_held")));
      await until(async () => (await held()).filter((n) => n === 1).length === 1, 10_000);
      for (const pod of pods) expect(pod.alive()).toBe(true);
      await relayAcrossAll(pods);
    }, 60_000);

    async function relayAcrossAll([a, b, c]: [ServerProcess, ServerProcess, ServerProcess]) {
      await roomAcross(a, b);
      expect(await listed(c, "VIEW")).toEqual(oneRoomOfTwo);
    }

    it("hands the rooms over on SIGTERM: exit code 0, and the players sit down again at another", async () => {
      const [a, b, c] = await three();
      const { host, guest } = await roomAcross(a, b);

      const asked = Date.now();
      expect(await a.terminate()).toEqual({ code: 0, signal: null });
      // Well inside the 15 s that compose.yaml gives a container to stop.
      expect(Date.now() - asked).toBeLessThan(8000);
      await host.closedWith(5000);
      await guest.closedWith(5000);

      // The first page comes back at once: nothing here waits for a heartbeat to run out.
      const host2 = await connect(c, "HOST");
      expect(await sitDown(host2, "HOST")).toMatchObject({ room: "ROOM1", isHost: true });
      const guest2 = await connect(b, "GUEST");
      expect(await sitDown(guest2, "GUEST")).toMatchObject({ room: "ROOM1", isHost: false });
      await relay(host2, guest2, "HOST", 3);
      expect(await listed(b, "VIEW1")).toEqual(oneRoomOfTwo);
      expect(await listed(c, "VIEW2")).toEqual(oneRoomOfTwo);
    }, 60_000);

    it("takes over the room of a killed process and tells the pages that were routed to it", async () => {
      const [a, b, c] = await three();
      const { host, guest } = await roomAcross(a, b);

      expect(await a.kill()).toMatchObject({ signal: "SIGKILL" });
      await host.closedWith(5000);
      // The guest is connected to a live process: that one has to tell it that its room moved.
      await guest.closedWith(12_000);

      // The host's page comes back at once, long before anyone knows the process is dead.
      const [host2, seat] = await rejoin(c, "HOST");
      expect(seat).toMatchObject({ room: "ROOM1", isHost: true });
      const [guest2, guestSeat] = await rejoin(b, "GUEST");
      expect(guestSeat).toMatchObject({ room: "ROOM1", isHost: false });
      const adopted = await Promise.all([
        b.metric("tetrizz_rooms_adopted_total"),
        c.metric("tetrizz_rooms_adopted_total"),
      ]);
      expect(adopted[0]! + adopted[1]!).toBe(1);
      await relay(guest2, host2, "GUEST", 4);
      expect(await listed(b, "VIEW1")).toEqual(oneRoomOfTwo);
      expect(await listed(c, "VIEW2")).toEqual(oneRoomOfTwo);
    }, 60_000);

    it("never runs the jobs twice while the holder is killed and replaced", async () => {
      const env = settings();
      const pods = await three(env);
      const holders = async (among: ServerProcess[]) => {
        const held = await Promise.all(among.map((pod) => pod.metric("tetrizz_lease_held")));
        return among.filter((_, i) => held[i] === 1);
      };
      await until(async () => (await holders(pods)).length === 1, 10_000);
      const first = (await holders(pods))[0]!;
      const rest = pods.filter((pod) => pod !== first);
      await first.kill();

      let most = 0;
      await until(async () => {
        const now = (await holders(rest)).length;
        most = Math.max(most, now);
        return now === 1;
      }, 12_000);
      // A new process in its place, as a restart policy would start one: it does not take the jobs.
      const replacement = await start(env);
      for (let i = 0; i < 20; i++) {
        most = Math.max(most, (await holders([...rest, replacement])).length);
        await pause(100);
      }
      expect(most).toBe(1);
      expect(await replacement.metric("tetrizz_lease_held")).toBe(0);
    }, 60_000);
  });
}
