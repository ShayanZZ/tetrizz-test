/**
 * The Redis-compatible backplane against real stores: Valkey and Redis servers started from the
 * binaries on this machine (see tests/helpers/store.ts). The contract every backplane must keep
 * runs here too; the rest is what only a real store can show: two processes at once, expiry,
 * renewal, a store that forgets or dies, messages in order, a subscription that is cut.
 */
import { Redis } from "ioredis";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { afterAll, beforeAll } from "vitest";
import type { BusMessage, RoomSnapshot } from "@tetrizz/protocol";
import {
  createRedisBackplane,
  parseBusMessage,
  ownerOfStored,
  parseListing,
  parseSnapshot,
  redactStoreError,
  type RedisBackplane,
  type RedisBackplaneOptions,
} from "../../apps/server/src/backplane-redis";
import { backplaneContract, listing } from "../helpers/backplane-contract";
import { failoverContract } from "../helpers/failover-contract";
import { leaseContract } from "../helpers/lease-contract";
import {
  freshPrefix,
  startStore,
  storeIsInstalled,
  storeIsRequired,
  stores,
  until,
  type Store,
} from "../helpers/store";

describe("what comes out of the store is checked", () => {
  it("passes a bus message on only with the fields its kind needs", () => {
    const good: BusMessage[] = [
      { k: "open", link: "a/1", id: "P", name: "N", frame: "{}" },
      { k: "frame", link: "a/1", text: "{}" },
      { k: "close", link: "a/1" },
      { k: "back", link: "a/1", text: "{}" },
      { k: "seated", link: "a/1" },
      { k: "left", link: "a/1" },
      { k: "drop", link: "a/1" },
      { k: "evict", id: "P" },
      { k: "release", id: "P", except: "ROOM" },
    ];
    for (const message of good) expect(parseBusMessage(message)).toEqual(message);
    for (const bad of [
      null,
      "text",
      42,
      {},
      { k: "nope" },
      { k: "toString" },
      { k: "frame", link: "a/1" },
      { k: "frame", link: 1, text: "x" },
      { k: "release", id: "P" },
      { k: "open", link: "a", id: "P", name: "N" },
    ])
      expect(parseBusMessage(bad)).toBeNull();
  });

  it("reads a listing back, with the owner it was stored under, and refuses anything else", () => {
    const stored = listing("ABCD", { owner: "pod-a", host: "ANA" });
    const text = `pod-a|${JSON.stringify(stored)}`;
    expect(parseListing(text)).toEqual(stored);
    // The text before the bar is the owner, whatever the JSON says.
    expect(parseListing(`pod-z|${JSON.stringify(stored)}`)?.owner).toBe("pod-z");
    for (const bad of [
      null,
      "",
      "garbage",
      "|{}",
      "pod-a|",
      "pod-a|not json",
      "pod-a|[]",
      "pod-a|null",
      `pod-a|${JSON.stringify({ ...stored, visibility: "secret" })}`,
      `pod-a|${JSON.stringify({ ...stored, players: "3" })}`,
      `pod-a|${JSON.stringify({ ...stored, present: 1 })}`,
    ])
      expect(parseListing(bad)).toBeNull();
  });

  it("reads the owner a stored value was written under, and nothing from text without one", () => {
    expect(ownerOfStored("pod-a|{}")).toBe("pod-a");
    for (const bad of [null, "", "|{}", "no bar at all"]) expect(ownerOfStored(bad)).toBeNull();
  });

  it("reads a snapshot back only when it has what a room needs", () => {
    const good: RoomSnapshot = {
      code: "ABCD",
      hostId: "H",
      seed: 7,
      settings: { rows: 9 },
      password: "hash",
      visibility: "private",
      createdAt: 5,
      seats: [
        { id: "H", username: "ANA", state: { role: "player", joined: 1, ready: true } },
        { id: "S", username: "BEN", state: { role: "spec", joined: 2 } },
      ],
    };
    expect(parseSnapshot(JSON.stringify(good))).toEqual(good);
    const without = (key: string): string => {
      const copy: Record<string, unknown> = { ...good };
      delete copy[key];
      return JSON.stringify(copy);
    };
    for (const bad of [
      null,
      "",
      "garbage",
      "[]",
      "null",
      "42",
      without("hostId"),
      without("seats"),
      without("settings"),
      JSON.stringify({ ...good, seed: "7" }),
      JSON.stringify({ ...good, visibility: "secret" }),
      JSON.stringify({ ...good, settings: [] }),
      JSON.stringify({ ...good, seats: [null] }),
      JSON.stringify({ ...good, seats: [{ id: "H", username: "A" }] }),
      JSON.stringify({
        ...good,
        seats: [{ id: "H", username: "A", state: { role: "boss", joined: 1 } }],
      }),
    ])
      expect(parseSnapshot(bad)).toBeNull();
  });

  it("cuts the store's password out of an error", () => {
    const url = "redis://user:s3cret%21pw@store.internal:6379";
    expect(redactStoreError(new Error("AUTH failed for s3cret!pw at store"), url)).toBe(
      "AUTH failed for *** at store",
    );
    expect(redactStoreError("plain text", url)).toBe("plain text");
    expect(redactStoreError(new Error("no password here"), "not a url")).toBe("no password here");
    expect(redactStoreError(new Error("no password here"), "redis://store:6379")).toBe(
      "no password here",
    );
  });
});

describe("a store for the backplane tests", () => {
  it.runIf(storeIsRequired)(
    "is installed (TEST_REQUIRE_STORE=1 makes a missing one a failure)",
    () => {
      expect(storeIsInstalled).toBe(true);
      expect(stores.map((s) => s.name)).toEqual(["valkey", "redis"]);
    },
  );
});

for (const kind of storeIsInstalled ? stores : []) {
  describe(`the Redis backplane on ${kind.name}`, () => {
    let store: Store;
    beforeAll(async () => {
      store = await startStore(kind);
    }, 30_000);
    afterAll(async () => {
      await store.stop();
    });

    let prefix = "";
    let problems: string[] = [];
    const opened: RedisBackplane[] = [];
    const raws: Redis[] = [];
    beforeEach(() => {
      prefix = freshPrefix();
      problems = [];
    });
    afterEach(async () => {
      await Promise.all(opened.splice(0).map((bp) => bp.close()));
      for (const raw of raws.splice(0)) raw.disconnect();
    });

    const pod = async (
      podId: string,
      over: Partial<RedisBackplaneOptions> = {},
    ): Promise<RedisBackplane> => {
      const bp = createRedisBackplane({
        url: store.url,
        podId,
        keyPrefix: prefix,
        onProblem: (what, message) => problems.push(`${podId}: ${what}: ${message}`),
        ...over,
      });
      opened.push(bp);
      await bp.ready();
      return bp;
    };
    const raw = (): Redis => {
      const client = new Redis(store.url);
      raws.push(client);
      return client;
    };
    const room = (code: string): string => `{${prefix}}:room:${code}`;
    const publicSet = (): string => `{${prefix}}:public`;
    const channel = (podId: string): string => `{${prefix}}:bus:${podId}`;
    const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

    backplaneContract(`redis on ${kind.name}`, async () => {
      const bp = createRedisBackplane({ url: store.url, podId: "pod-a", keyPrefix: freshPrefix() });
      await bp.ready();
      return Object.assign(bp, { dispose: () => bp.close() });
    });

    describe("the directory", () => {
      it("gives a code to one of two processes that claim it at the same moment", async () => {
        const a = await pod("pod-a");
        const b = await pod("pod-b");
        for (let i = 0; i < 30; i++) {
          const code = `RACE${i}`;
          const [fromA, fromB] = await Promise.all([
            a.claimRoom(listing(code, { owner: "pod-a" })),
            b.claimRoom(listing(code, { owner: "pod-b" })),
          ]);
          expect([fromA, fromB].filter(Boolean)).toHaveLength(1);
          const winner = fromA ? "pod-a" : "pod-b";
          expect((await a.findRoom(code))?.owner).toBe(winner);
          expect((await b.findRoom(code))?.owner).toBe(winner);
        }
      });

      it("shows a room, and the public list, to every process", async () => {
        const a = await pod("pod-a");
        const b = await pod("pod-b", { listCacheMs: 0 });
        await a.claimRoom(listing("ONE", { createdAt: 1, host: "ANA" }));
        await a.claimRoom(listing("TWO", { createdAt: 2, visibility: "private" }));
        await a.claimRoom(listing("THREE", { createdAt: 3, host: "BEN" }));
        expect(await b.findRoom("ONE")).toMatchObject({ owner: "pod-a", host: "ANA" });
        const { rooms, total } = await b.publicRooms(10);
        expect(rooms.map((r) => r.code)).toEqual(["THREE", "ONE"]);
        expect(total).toBe(2);
      });

      it("lets another process neither change nor remove a room", async () => {
        const a = await pod("pod-a");
        const b = await pod("pod-b");
        await a.claimRoom(listing("MINE", { players: 1 }));
        await b.updateRoom(listing("MINE", { owner: "pod-b", players: 9 }));
        await b.releaseRoom("MINE", "pod-b");
        expect((await a.findRoom("MINE"))?.players).toBe(1);
        expect(await b.claimRoom(listing("MINE", { owner: "pod-b" }))).toBe(false);
        expect(b.held()).toBe(0);
      });

      it("follows a room that comes and goes from the public list", async () => {
        const a = await pod("pod-a");
        const b = await pod("pod-b", { listCacheMs: 0 });
        await a.claimRoom(listing("ROOM", { present: false }));
        expect((await b.publicRooms(10)).total).toBe(0);
        await a.updateRoom(listing("ROOM", { present: true, players: 2 }));
        expect((await b.publicRooms(10)).rooms.map((r) => r.players)).toEqual([2]);
        await a.updateRoom(listing("ROOM", { present: false }));
        expect((await b.publicRooms(10)).total).toBe(0);
        await a.updateRoom(listing("ROOM", { present: true, visibility: "private" }));
        expect((await b.publicRooms(10)).total).toBe(0);
        expect(await raw().zcard(publicSet())).toBe(0);
      });

      it("keeps a room for as long as its owner lives", async () => {
        const a = await pod("pod-a", { ttlMs: 300, renewMs: 80 });
        const b = await pod("pod-b");
        await a.claimRoom(listing("ALIVE"));
        await pause(1000);
        expect((await b.findRoom("ALIVE"))?.owner).toBe("pod-a");
      });

      it("forgets a room whose owner stopped renewing it, frees its code and cleans the list", async () => {
        // A process that died: its rooms are not renewed (the renewal is set to far away).
        const dead = await pod("pod-dead", { ttlMs: 250, renewMs: 3_600_000 });
        const b = await pod("pod-b", { listCacheMs: 0 });
        await dead.claimRoom(listing("GHOST", { createdAt: 5 }));
        await dead.claimRoom(listing("SPIRIT", { createdAt: 6, owner: "pod-dead" }));
        expect((await b.publicRooms(10)).total).toBe(2);
        // The two rooms were claimed one after the other with the same lifetime, so the second one can
        // outlive the first by a few milliseconds (on a busy CI runner it did): wait for both.
        await until(
          async () => (await b.findRoom("GHOST")) === null && (await b.findRoom("SPIRIT")) === null,
        );
        const after = await b.publicRooms(10);
        expect(after).toEqual({ rooms: [], total: 0 });
        await until(async () => (await raw().zcard(publicSet())) === 0);
        expect(await b.claimRoom(listing("GHOST", { owner: "pod-b" }))).toBe(true);
      });

      it("puts its rooms back when the store lost them", async () => {
        const a = await pod("pod-a");
        const b = await pod("pod-b", { listCacheMs: 0 });
        await a.claimRoom(listing("KEEP", { createdAt: 4 }));
        await raw().flushall();
        expect(await b.findRoom("KEEP")).toBeNull();
        await a.renew();
        expect(await b.findRoom("KEEP")).toMatchObject({ owner: "pod-a", createdAt: 4 });
        expect((await b.publicRooms(10)).rooms.map((r) => r.code)).toEqual(["KEEP"]);
        expect(problems.some((p) => p.includes("restored"))).toBe(true);
      });

      it("reports a code another process took meanwhile, and leaves that process's room alone", async () => {
        const a = await pod("pod-a");
        const b = await pod("pod-b");
        await a.claimRoom(listing("BOTH", { host: "FIRST" }));
        await raw().flushall();
        expect(await b.claimRoom(listing("BOTH", { owner: "pod-b", host: "SECOND" }))).toBe(true);
        await a.renew();
        expect(await a.findRoom("BOTH")).toMatchObject({ owner: "pod-b", host: "SECOND" });
        expect(problems.some((p) => p.includes("conflict"))).toBe(true);
        // Said once: the room is not fought over again at the next renewal.
        expect(a.held()).toBe(0);
      });

      it("takes its rooms out when told to drain, and does not put them back", async () => {
        const a = await pod("pod-a");
        const b = await pod("pod-b", { listCacheMs: 0 });
        await a.claimRoom(listing("ONE", { createdAt: 1 }));
        await a.claimRoom(listing("TWO", { createdAt: 2 }));
        expect(a.held()).toBe(2);
        await a.drain();
        expect(a.held()).toBe(0);
        expect(await b.findRoom("ONE")).toBeNull();
        expect(await b.findRoom("TWO")).toBeNull();
        await a.renew();
        expect(await b.findRoom("ONE")).toBeNull();
        expect((await b.publicRooms(10)).total).toBe(0);
        expect(await b.claimRoom(listing("ONE", { owner: "pod-b" }))).toBe(true);
      });

      it("copes with a value in the store that is not a listing", async () => {
        const a = await pod("pod-a", { listCacheMs: 0 });
        const client = raw();
        await client.set(room("JUNK"), "garbage");
        await client.zadd(publicSet(), 1, "JUNK");
        expect(await a.findRoom("JUNK")).toBeNull();
        expect((await a.publicRooms(10)).total).toBe(0);
        // The key is still there, so the code is not free until it expires.
        expect(await a.claimRoom(listing("JUNK"))).toBe(false);
      });

      it("answers the list from a short cache, drops it for its own changes, and asks the store once for many readers", async () => {
        const a = await pod("pod-a", { listCacheMs: 5000 });
        const b = await pod("pod-b");
        await b.claimRoom(listing("FIRST", { owner: "pod-b", createdAt: 1 }));
        const before = a.activity();
        const many = await Promise.all(Array.from({ length: 10 }, () => a.publicRooms(10)));
        for (const answer of many) expect(answer.rooms.map((r) => r.code)).toEqual(["FIRST"]);
        // One read of the set and one read of the rooms for ten readers.
        expect(a.activity() - before).toBe(2);
        await b.claimRoom(listing("SECOND", { owner: "pod-b", createdAt: 2 }));
        const again = a.activity();
        expect((await a.publicRooms(10)).total).toBe(1);
        expect(a.activity()).toBe(again);
        // Its own change makes the next list fresh, with the other process's change in it.
        await a.claimRoom(listing("THIRD", { createdAt: 3 }));
        expect((await a.publicRooms(10)).rooms.map((r) => r.code)).toEqual([
          "THIRD",
          "SECOND",
          "FIRST",
        ]);
      });
    });

    describe("the bus", () => {
      const collect = (bp: RedisBackplane): Array<{ from: string; message: BusMessage }> => {
        const got: Array<{ from: string; message: BusMessage }> = [];
        bp.bus.onMessage((from, message) => void got.push({ from, message }));
        return got;
      };

      it("delivers messages in order from one process to another", async () => {
        const a = await pod("pod-a");
        const b = await pod("pod-b");
        const got = collect(b);
        for (let i = 0; i < 300; i++)
          a.bus.send("pod-b", { k: "frame", link: "pod-a/1", text: String(i) });
        await until(() => got.length === 300);
        expect(got.map((g) => (g.message as { text: string }).text)).toEqual(
          Array.from({ length: 300 }, (_, i) => String(i)),
        );
        expect(new Set(got.map((g) => g.from))).toEqual(new Set(["pod-a"]));
      });

      it("sends a broadcast to every other process and not to the sender", async () => {
        const a = await pod("pod-a");
        const b = await pod("pod-b");
        const c = await pod("pod-c");
        const [gotA, gotB, gotC] = [collect(a), collect(b), collect(c)];
        a.bus.broadcast({ k: "evict", id: "PLAYER" });
        await Promise.all([a.idle(), b.idle(), c.idle()]);
        expect(gotB).toEqual([{ from: "pod-a", message: { k: "evict", id: "PLAYER" } }]);
        expect(gotC).toEqual([{ from: "pod-a", message: { k: "evict", id: "PLAYER" } }]);
        expect(gotA).toEqual([]);
      });

      it("knows when everything sent has arrived", async () => {
        const a = await pod("pod-a");
        const b = await pod("pod-b");
        const got = collect(b);
        for (let i = 0; i < 100; i++) a.bus.send("pod-b", { k: "close", link: `pod-a/${i}` });
        await a.idle();
        await b.idle();
        expect(got).toHaveLength(100);
      });

      it("ignores what is not a message, and goes on", async () => {
        const a = await pod("pod-a");
        const b = await pod("pod-b");
        const got = collect(b);
        const client = raw();
        for (const text of [
          "not json",
          "[]",
          JSON.stringify({ m: { k: "close", link: "x" } }),
          JSON.stringify({ f: 7, m: { k: "close", link: "x" } }),
          JSON.stringify({ f: "pod-a", m: { k: "frame", link: "x" } }),
          JSON.stringify({ f: "pod-a", m: { k: "nope" } }),
        ])
          await client.publish(channel("pod-b"), text);
        a.bus.send("pod-b", { k: "close", link: "ok" });
        await until(() => got.length === 1);
        expect(got[0]?.message).toEqual({ k: "close", link: "ok" });
      });

      it("keeps delivering after a handler threw, to the handlers after it too", async () => {
        const a = await pod("pod-a");
        const b = await pod("pod-b");
        b.bus.onMessage(() => {
          throw new Error("handler broke");
        });
        const got = collect(b);
        a.bus.send("pod-b", { k: "close", link: "1" });
        a.bus.send("pod-b", { k: "close", link: "2" });
        await until(() => got.length === 2);
        expect(problems.some((p) => p.includes("handler broke"))).toBe(true);
      });

      it("tells the room model once when the subscription is cut, and works again after", async () => {
        const a = await pod("pod-a");
        const b = await pod("pod-b");
        let resets = 0;
        const states: boolean[] = [];
        a.bus.onReset(() => void resets++);
        a.onStatus((up) => void states.push(up));
        const got = collect(b);
        await raw().call("CLIENT", "KILL", "TYPE", "pubsub");
        await until(() => resets === 1);
        await until(() => a.isUp() && b.isUp(), 10_000);
        expect(resets).toBe(1);
        expect(states).toEqual([false, true]);
        a.bus.send("pod-b", { k: "close", link: "after" });
        await until(() => got.length === 1);
      });

      it("drops a message sent while the store is gone, is down once for the whole gap, and puts its rooms back", async () => {
        const a = await pod("pod-a");
        let resets = 0;
        a.bus.onReset(() => void resets++);
        await a.claimRoom(listing("SURVIVOR", { createdAt: 9 }));
        await store.kill();
        try {
          await until(() => !a.isUp(), 10_000);
          expect(resets).toBe(1);
          expect(() => {
            for (let i = 0; i < 5; i++) a.bus.send("pod-b", { k: "close", link: "lost" });
            a.bus.broadcast({ k: "evict", id: "P" });
          }).not.toThrow();
          await expect(a.claimRoom(listing("DURING"))).rejects.toThrow();
          await expect(a.findRoom("SURVIVOR")).rejects.toThrow();
        } finally {
          await store.start();
        }
        await until(() => a.isUp(), 15_000);
        expect(resets).toBe(1);
        // The store came back empty: the owner puts its room back by itself.
        await until(async () => (await a.findRoom("SURVIVOR"))?.createdAt === 9, 10_000);
        expect(await a.claimRoom(listing("AFTER"))).toBe(true);
      }, 40_000);
    });

    describe("failover", () => {
      const heartbeatKey = (podId: string): string => `{${prefix}}:pod:${podId}`;
      const snapshotKey = (code: string): string => `{${prefix}}:snap:${code}`;
      const registry = (): string => `{${prefix}}:pods`;
      const index = (podId: string): string => `{${prefix}}:pod-rooms:${podId}`;
      const snapshot = (code: string, over: Partial<RoomSnapshot> = {}): RoomSnapshot => ({
        code,
        hostId: "H",
        seed: 1,
        settings: {},
        password: "",
        visibility: "public",
        createdAt: 1,
        seats: [{ id: "H", username: "H", state: { role: "player", joined: 1 } }],
        ...over,
      });
      /** A process whose own heartbeat timer stays out of the way: a test sends it by hand. */
      const quiet = async (podId: string, over: Partial<RedisBackplaneOptions> = {}) => {
        const bp = await pod(podId, { beatMs: 600_000, listCacheMs: 0, ...over });
        await bp.heartbeat();
        return bp;
      };

      failoverContract(`redis on ${kind.name}`, async () => {
        const keyPrefix = freshPrefix();
        const made = new Map<string, RedisBackplane>();
        const client = new Redis(store.url);
        return {
          async pod(id) {
            let bp = made.get(id);
            if (!bp) {
              bp = createRedisBackplane({
                url: store.url,
                podId: id,
                keyPrefix,
                listCacheMs: 0,
                beatMs: 600_000,
              });
              made.set(id, bp);
              await bp.ready();
              await bp.heartbeat();
            }
            return bp;
          },
          // The process keeps running; only its heartbeat is gone, as after a long pause.
          pause: async (id) => void (await client.del(`{${keyPrefix}}:pod:${id}`)),
          async dispose() {
            await Promise.all([...made.values()].map((bp) => bp.close()));
            client.disconnect();
          },
        };
      });

      it("keeps a heartbeat going, lets a crashed process's run out, and takes a stopped process's away at once", async () => {
        const a = await pod("pod-a", { podTtlMs: 600, beatMs: 100, listCacheMs: 0 });
        const b = await pod("pod-b", { listCacheMs: 0 });
        await a.heartbeat();
        await pause(1500);
        // Well past the expiry, and still there: it is renewed.
        expect(await b.failover.deadPods(["pod-a"])).toEqual([]);
        a.crash();
        await until(async () => (await b.failover.deadPods(["pod-a"])).length === 1, 4000);

        const c = await quiet("pod-c");
        expect(await b.failover.deadPods(["pod-c"])).toEqual([]);
        expect(await raw().sismember(registry(), "pod-c")).toBe(1);
        await c.close();
        expect(await b.failover.deadPods(["pod-c"])).toEqual(["pod-c"]);
        expect(await raw().sismember(registry(), "pod-c")).toBe(0);
      }, 20_000);

      it("leaves its rooms for the others when it hands over, and they adopt them at once", async () => {
        const a = await quiet("pod-a");
        const b = await quiet("pod-b");
        for (const code of ["ONE", "TWO"]) {
          await a.claimRoom(listing(code, { owner: "pod-a" }));
          await a.failover.saveSnapshot(code, "pod-a", snapshot(code, { seed: code.length }));
        }
        expect(await b.failover.deadPods(["pod-a"])).toEqual([]);
        expect(await a.handOver()).toBe(2);
        // No waiting for the heartbeat to run out: it is gone, and the rooms are still listed.
        expect(await raw().exists(heartbeatKey("pod-a"))).toBe(0);
        expect(await b.failover.deadPods(["pod-a"])).toEqual(["pod-a"]);
        expect(await b.findRoom("ONE")).toMatchObject({ owner: "pod-a" });
        expect(a.held()).toBe(0);
        const found = await b.failover.orphans(10);
        expect(found.map((o) => o.code).sort()).toEqual(["ONE", "TWO"]);
        for (const { code, owner } of found)
          expect(await b.failover.adoptRoom(code, owner)).toMatchObject({ code });
        expect(b.held()).toBe(2);
        expect(await b.findRoom("ONE")).toMatchObject({ owner: "pod-b" });
        expect(problems).toEqual([]);
      });

      it("does not bring its heartbeat back, nor renew a room, after it handed over", async () => {
        const a = await quiet("pod-a", { ttlMs: 1500 });
        await a.claimRoom(listing("ONE", { owner: "pod-a" }));
        await a.failover.saveSnapshot("ONE", "pod-a", snapshot("ONE"));
        await a.handOver();
        await a.heartbeat();
        await a.renew();
        expect(await raw().exists(heartbeatKey("pod-a"))).toBe(0);
        // The room is nobody's to renew: it lives out its last lifetime and goes.
        await pause(1900);
        expect(await raw().exists(room("ONE"), snapshotKey("ONE"))).toBe(0);
        // Said twice, done once.
        expect(await a.handOver()).toBe(0);
      });

      it("gives each room and its snapshot a full lifetime when it hands over, and puts back a snapshot the store lost", async () => {
        const a = await quiet("pod-a", { ttlMs: 4000, renewMs: 600_000 });
        await a.claimRoom(listing("FRESH", { owner: "pod-a" }));
        await a.failover.saveSnapshot("FRESH", "pod-a", snapshot("FRESH", { seed: 9 }));
        await a.claimRoom(listing("LOST", { owner: "pod-a" }));
        await a.failover.saveSnapshot("LOST", "pod-a", snapshot("LOST", { seed: 4 }));
        await raw().del(snapshotKey("LOST"));
        await pause(2500);
        expect(await raw().pttl(room("FRESH"))).toBeLessThan(2000);
        await a.handOver();
        expect(await raw().pttl(room("FRESH"))).toBeGreaterThan(3000);
        expect(await raw().pttl(snapshotKey("FRESH"))).toBeGreaterThan(3000);
        expect(parseSnapshot(await raw().get(snapshotKey("LOST")))?.seed).toBe(4);
      }, 20_000);

      it("stays in the registry when it closes after handing over, so another process still finds its rooms", async () => {
        const a = await quiet("pod-a");
        const b = await quiet("pod-b");
        await a.claimRoom(listing("LEFT", { owner: "pod-a" }));
        await a.failover.saveSnapshot("LEFT", "pod-a", snapshot("LEFT"));
        await a.handOver();
        await a.close();
        expect(await raw().sismember(registry(), "pod-a")).toBe(1);
        expect(await b.failover.orphans(10)).toEqual([{ code: "LEFT", owner: "pod-a" }]);
        expect(await b.failover.adoptRoom("LEFT", "pod-a")).not.toBeNull();
        // Nothing is left under it, so the next look forgets the stopped process.
        expect(await b.failover.orphans(10)).toEqual([]);
        expect(await raw().sismember(registry(), "pod-a")).toBe(0);
      });

      it("takes the heartbeat away even with no room to leave", async () => {
        const a = await quiet("pod-a");
        const b = await quiet("pod-b");
        expect(await a.handOver()).toBe(0);
        expect(await b.failover.deadPods(["pod-a"])).toEqual(["pod-a"]);
        expect(await b.failover.orphans(10)).toEqual([]);
        expect(await raw().sismember(registry(), "pod-a")).toBe(0);
      });

      it("does not hold up a stop when the store cannot answer", async () => {
        const a = await quiet("pod-a");
        await a.claimRoom(listing("ONE", { owner: "pod-a" }));
        await store.kill();
        try {
          const started = Date.now();
          await a.handOver();
          expect(Date.now() - started).toBeLessThan(8000);
        } finally {
          await store.start();
        }
      }, 30_000);

      it("forgets a stopped process once its rooms are adopted", async () => {
        const a = await quiet("pod-a", { podTtlMs: 500 });
        const b = await quiet("pod-b");
        for (const code of ["ONE", "TWO"]) {
          await a.claimRoom(listing(code, { owner: "pod-a" }));
          await a.failover.saveSnapshot(code, "pod-a", snapshot(code));
        }
        expect(await raw().smembers(index("pod-a"))).toHaveLength(2);
        a.crash();
        await until(async () => (await b.failover.deadPods(["pod-a"])).length === 1, 4000);
        const found = await b.failover.orphans(10);
        expect(found.map((o) => o.code).sort()).toEqual(["ONE", "TWO"]);
        for (const { code, owner } of found)
          expect(await b.failover.adoptRoom(code, owner)).not.toBeNull();
        expect(b.held()).toBe(2);
        expect(await raw().smembers(index("pod-b"))).toHaveLength(2);
        expect(await raw().smembers(index("pod-a"))).toEqual([]);
        // The next look finds nothing and forgets the process.
        expect(await b.failover.orphans(10)).toEqual([]);
        expect(await raw().sismember(registry(), "pod-a")).toBe(0);
      }, 20_000);

      it("does not forget a stopped process that came back, or one that still has rooms", async () => {
        const a = await quiet("pod-a");
        const b = await quiet("pod-b");
        await a.claimRoom(listing("KEPT", { owner: "pod-a" }));
        await raw().del(heartbeatKey("pod-a"));
        // Stopped, but it has a room (no snapshot): the room is cleaned out first, never the process.
        expect(await b.failover.orphans(10)).toEqual([{ code: "KEPT", owner: "pod-a" }]);
        expect(await raw().sismember(registry(), "pod-a")).toBe(1);
        // It comes back before anyone looks again.
        await a.heartbeat();
        expect(await b.failover.deadPods(["pod-a"])).toEqual([]);
        expect(await b.failover.orphans(10)).toEqual([]);
        expect(await raw().sismember(registry(), "pod-a")).toBe(1);
      });

      it("keeps a room's snapshot for as long as the room, and removes it with the room", async () => {
        const a = await quiet("pod-a", { ttlMs: 1500, renewMs: 200, podTtlMs: 500 });
        const b = await quiet("pod-b");
        await a.claimRoom(listing("SNAP", { owner: "pod-a" }));
        await a.failover.saveSnapshot("SNAP", "pod-a", snapshot("SNAP", { seed: 5 }));
        await pause(2200);
        // Longer than the expiry: the owner renewed both.
        expect(await raw().exists(room("SNAP"), snapshotKey("SNAP"))).toBe(2);
        expect(parseSnapshot(await raw().get(snapshotKey("SNAP")))?.seed).toBe(5);
        await a.releaseRoom("SNAP", "pod-a");
        expect(await raw().exists(room("SNAP"), snapshotKey("SNAP"))).toBe(0);
        expect(await raw().smembers(index("pod-a"))).toEqual([]);

        await a.claimRoom(listing("GONE", { owner: "pod-a" }));
        await a.failover.saveSnapshot("GONE", "pod-a", snapshot("GONE"));
        a.crash();
        await pause(2200);
        // Nobody renews a crashed process's room, and the snapshot goes with it.
        expect(await raw().exists(room("GONE"), snapshotKey("GONE"))).toBe(0);
        // What is left is an index entry of a room that expired: it is not an orphan, and the
        // stopped process is forgotten with it.
        expect(await raw().smembers(index("pod-a"))).toEqual(["GONE"]);
        expect(await b.failover.orphans(10)).toEqual([]);
        expect(await raw().smembers(index("pod-a"))).toEqual([]);
        expect(await b.failover.orphans(10)).toEqual([]);
        expect(await raw().sismember(registry(), "pod-a")).toBe(0);
      }, 20_000);

      it("puts a room and its snapshot back when the store lost everything, without taking that for a loss", async () => {
        const a = await quiet("pod-a");
        const b = await quiet("pod-b");
        const lost: string[] = [];
        a.failover.onLost((code) => void lost.push(code));
        await a.claimRoom(listing("BACK", { owner: "pod-a", createdAt: 4 }));
        await a.failover.saveSnapshot("BACK", "pod-a", snapshot("BACK", { seed: 77 }));
        await raw().flushall();
        // The heartbeat had lapsed too: this one renews the room at once, and finds nobody else owns it.
        await a.heartbeat();
        await b.heartbeat();
        expect(lost).toEqual([]);
        expect(await b.findRoom("BACK")).toMatchObject({ owner: "pod-a", createdAt: 4 });
        await raw().del(heartbeatKey("pod-a"));
        expect(await b.failover.adoptRoom("BACK", "pod-a")).toMatchObject({ seed: 77 });
      });

      it("finds out through its next heartbeat that a room was adopted while it was paused", async () => {
        const a = await quiet("pod-a");
        const b = await quiet("pod-b");
        const lost: string[] = [];
        a.failover.onLost((code) => void lost.push(code));
        await a.claimRoom(listing("MINE", { owner: "pod-a" }));
        await a.failover.saveSnapshot("MINE", "pod-a", snapshot("MINE"));
        await raw().del(heartbeatKey("pod-a"));
        expect(await b.failover.adoptRoom("MINE", "pod-a")).not.toBeNull();
        expect(lost).toEqual([]);
        await a.heartbeat();
        expect(lost).toEqual(["MINE"]);
        expect(a.held()).toBe(0);
        expect(await a.findRoom("MINE")).toMatchObject({ owner: "pod-b" });
        expect(problems.some((p) => p.includes("conflict"))).toBe(true);
      });

      it("removes the rooms an earlier process left under the same id", async () => {
        const first = await quiet("pod-a");
        await first.claimRoom(listing("OLD", { owner: "pod-a" }));
        await first.failover.saveSnapshot("OLD", "pod-a", snapshot("OLD"));
        first.crash();
        // The same id again, without a new one: nobody can run OLD and nobody would adopt it.
        const second = await pod("pod-a", { listCacheMs: 0 });
        await until(async () => (await second.findRoom("OLD")) === null);
        expect(await raw().exists(snapshotKey("OLD"))).toBe(0);
        expect(await raw().smembers(index("pod-a"))).toEqual([]);
        expect(problems.some((p) => p.includes("previous life"))).toBe(true);
        // A room this process claims at the same moment is not mistaken for a leftover.
        expect(await second.claimRoom(listing("NEW", { owner: "pod-a" }))).toBe(true);
        expect(await second.findRoom("NEW")).not.toBeNull();
      });

      it("does not run a room whose snapshot cannot be read, and frees its code", async () => {
        const a = await quiet("pod-a");
        const b = await quiet("pod-b");
        await a.claimRoom(listing("BAD", { owner: "pod-a" }));
        await a.failover.saveSnapshot("BAD", "pod-a", snapshot("BAD"));
        await raw().set(snapshotKey("BAD"), "not a snapshot");
        await raw().del(heartbeatKey("pod-a"));
        expect(await b.failover.adoptRoom("BAD", "pod-a")).toBeNull();
        expect(await b.findRoom("BAD")).toBeNull();
        expect(b.held()).toBe(0);
        expect(problems.some((p) => p.includes("could not be read"))).toBe(true);
        // A snapshot of another room under this code is no better.
        await a.claimRoom(listing("MIX", { owner: "pod-a" }));
        await a.failover.saveSnapshot("MIX", "pod-a", snapshot("OTHER"));
        expect(await b.failover.adoptRoom("MIX", "pod-a")).toBeNull();
        expect(await b.findRoom("MIX")).toBeNull();
      });

      it("never adopts from itself", async () => {
        const a = await quiet("pod-a");
        await a.claimRoom(listing("SELF", { owner: "pod-a" }));
        await a.failover.saveSnapshot("SELF", "pod-a", snapshot("SELF"));
        await raw().del(heartbeatKey("pod-a"));
        expect(await a.failover.adoptRoom("SELF", "pod-a")).toBeNull();
        expect(await a.failover.orphans(10)).toEqual([]);
        expect(await a.findRoom("SELF")).toMatchObject({ owner: "pod-a" });
      });

      it("says nothing about a process when the store cannot answer, instead of calling it stopped", async () => {
        const b = await quiet("pod-b");
        await store.kill();
        try {
          await expect(b.failover.deadPods(["pod-a", "pod-c"])).rejects.toThrow();
          await expect(b.failover.orphans(5)).rejects.toThrow();
          await expect(b.failover.adoptRoom("X", "pod-a")).rejects.toThrow();
        } finally {
          await store.start();
        }
      }, 20_000);
    });

    describe("leases", () => {
      const leaseKey = (name: string): string => `{${prefix}}:lease:${name}`;

      leaseContract(`redis on ${kind.name}`, async () => {
        const bp = createRedisBackplane({
          url: store.url,
          podId: "pod-a",
          keyPrefix: freshPrefix(),
          beatMs: 600_000,
        });
        await bp.ready();
        return { store: bp.leases, pass: pause, dispose: () => bp.close() };
      });

      it("keeps the holder's id under one key with the lifetime asked for, and moves the expiry on a renewal", async () => {
        const a = await pod("pod-a");
        const client = raw();
        expect(await a.leases.acquire("job", "pod-a", 5_000)).toBe(true);
        expect(await client.get(leaseKey("job"))).toBe("pod-a");
        const first = await client.pttl(leaseKey("job"));
        expect(first).toBeGreaterThan(3_000);
        expect(first).toBeLessThanOrEqual(5_000);
        await pause(300);
        expect(await a.leases.acquire("job", "pod-a", 60_000)).toBe(true);
        expect(await client.pttl(leaseKey("job"))).toBeGreaterThan(50_000);
        // Another holder's release leaves it alone; the holder's own takes the key away.
        await a.leases.release("job", "pod-b");
        expect(await client.get(leaseKey("job"))).toBe("pod-a");
        await a.leases.release("job", "pod-a");
        expect(await client.exists(leaseKey("job"))).toBe(0);
      });

      it("decides between two processes on one store", async () => {
        const a = await pod("pod-a");
        const b = await pod("pod-b");
        expect(await a.leases.acquire("job", "pod-a", 5_000)).toBe(true);
        expect(await b.leases.acquire("job", "pod-b", 5_000)).toBe(false);
        await a.leases.release("job", "pod-a");
        expect(await b.leases.acquire("job", "pod-b", 5_000)).toBe(true);
        expect(await a.leases.acquire("job", "pod-a", 5_000)).toBe(false);
      });

      it("refuses a lease without a name, a holder or a usable lifetime, and writes nothing", async () => {
        const a = await pod("pod-a");
        await expect(a.leases.acquire("", "pod-a", 1_000)).rejects.toThrow();
        await expect(a.leases.acquire("job", "", 1_000)).rejects.toThrow();
        await expect(a.leases.acquire("job", "pod-a", 0)).rejects.toThrow();
        await expect(a.leases.acquire("job", "pod-a", Number.NaN)).rejects.toThrow();
        await expect(a.leases.acquire("job", "pod-a", -5)).rejects.toThrow();
        expect(await raw().keys(`{${prefix}}:lease:*`)).toEqual([]);
      });

      it("rounds a lifetime with a fraction up to a whole millisecond", async () => {
        const a = await pod("pod-a");
        expect(await a.leases.acquire("job", "pod-a", 4_000.4)).toBe(true);
        const left = await raw().pttl(leaseKey("job"));
        expect(left).toBeGreaterThan(3_000);
        expect(left).toBeLessThanOrEqual(4_001);
      });

      it("keeps a lease apart from the rooms and the public list", async () => {
        const a = await pod("pod-a");
        await a.leases.acquire("job", "pod-a", 5_000);
        await a.leases.acquire("digest:2026-12-09", "pod-a", 5_000);
        expect(await a.publicRooms(10)).toEqual({ rooms: [], total: 0 });
        expect(await raw().zcard(publicSet())).toBe(0);
        expect(await a.findRoom("job")).toBeNull();
      });

      it("says nothing about who holds a lease when the store cannot answer", async () => {
        const a = await pod("pod-a");
        await store.kill();
        try {
          await expect(a.leases.acquire("job", "pod-a", 5_000)).rejects.toThrow();
          await expect(a.leases.release("job", "pod-a")).rejects.toThrow();
        } finally {
          await store.start();
        }
      }, 20_000);
    });

    describe("the address and the password", () => {
      it("works against a store that wants a password, and shows the password nowhere", async () => {
        const locked = await startStore(kind, { password: "s3cret-pass" });
        try {
          const good = createRedisBackplane({
            url: locked.url,
            podId: "pod-a",
            keyPrefix: prefix,
            onProblem: (what, message) => problems.push(`${what}: ${message}`),
          });
          opened.push(good);
          await good.ready();
          expect(await good.claimRoom(listing("SAFE"))).toBe(true);

          const wrongUrl = locked.url.replace("s3cret-pass", "wrong-pass");
          const bad = createRedisBackplane({
            url: wrongUrl,
            podId: "pod-b",
            keyPrefix: prefix,
            onProblem: (what, message) => problems.push(`${what}: ${message}`),
          });
          opened.push(bad);
          await expect(bad.ready(1500)).rejects.toThrow();
          expect(bad.isUp()).toBe(false);
          expect(problems.length).toBeGreaterThan(0);
          for (const problem of problems) {
            expect(problem).not.toContain("wrong-pass");
            expect(problem).not.toContain("s3cret-pass");
          }
        } finally {
          await Promise.all(opened.splice(0).map((bp) => bp.close()));
          await locked.stop();
        }
      }, 30_000);
    });
  });
}
