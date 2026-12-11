/**
 * The strongest test of the Redis backplane: the same random play that tests/unit/cluster.test.ts
 * runs on the in-memory cluster, run once on one process and once spread over three processes whose
 * directory and bus are a real Valkey or Redis server. Every player must be shown exactly the same
 * frames in the same order.
 *
 * Real network traffic has no "all delivered" signal of its own, so `settle` asks every backplane
 * to go idle (its commands answered, a message sent through the store received back, which arrives
 * after everything published before it) and goes round until a whole round changed nothing.
 */
import { describe, expect, it } from "vitest";
import { afterAll, beforeAll } from "vitest";
import { createMemoryCluster } from "@tetrizz/protocol";
import { createRedisBackplane, type RedisBackplane } from "../../apps/server/src/backplane-redis";
import {
  connect,
  create,
  expectPlayDidThings,
  expectSamePlay,
  join,
  last,
  manualTime,
  playRandom,
  referenceServers,
} from "../helpers/cluster-play";
import { player } from "../helpers/identity";
import {
  freshPrefix,
  startStore,
  storeIsInstalled,
  stores,
  until,
  type Store,
} from "../helpers/store";

const memorySettle = async (): Promise<void> => {
  for (let i = 0; i < 4; i++) await new Promise<void>((resolve) => setTimeout(resolve, 0));
};

for (const kind of storeIsInstalled ? stores : []) {
  describe(`a cluster on ${kind.name} behaves like one process`, () => {
    let store: Store;
    beforeAll(async () => {
      store = await startStore(kind);
    }, 30_000);
    afterAll(async () => {
      await store.stop();
    });

    /** Three processes (or as many as asked) on the shared store, and what it takes to wait for them. */
    async function fabric(pods: number, extra: { podTtlMs?: number; beatMs?: number } = {}) {
      const prefix = freshPrefix();
      const backplanes: RedisBackplane[] = [];
      for (let i = 0; i < pods; i++) {
        const bp = createRedisBackplane({
          url: store.url,
          podId: `pod-${i + 1}`,
          keyPrefix: prefix,
          // The list of another process's rooms may be a second old in service; a test needs it exact.
          listCacheMs: 0,
          ...extra,
        });
        backplanes.push(bp);
      }
      await Promise.all(backplanes.map((bp) => bp.ready()));
      const time = manualTime();
      const servers = referenceServers(backplanes, time);
      const activity = (): number => backplanes.reduce((n, bp) => n + bp.activity(), 0);
      const settle = async (): Promise<void> => {
        for (let round = 0; round < 60; round++) {
          const before = activity();
          await Promise.all(backplanes.map((bp) => bp.idle()));
          // Let the continuations of the answers that just arrived run.
          await new Promise<void>((resolve) => setImmediate(resolve));
          if (activity() === before) return;
        }
        throw new Error("the cluster did not go quiet");
      };
      const close = async (): Promise<void> => {
        await Promise.all(backplanes.map((bp) => bp.close()));
      };
      return { backplanes, servers, time, settle, close };
    }

    it.each([1, 2, 3])(
      "shows every player the same frames as one process (seed %i)",
      async (seed) => {
        const memory = createMemoryCluster();
        const time = manualTime();
        const alone = await playRandom(seed, 350, {
          servers: referenceServers([memory.pod("pod-1")], time),
          time,
          settle: memorySettle,
        });
        const real = await fabric(3);
        try {
          const spread = await playRandom(seed, 350, real);
          expectPlayDidThings(alone);
          expectSamePlay(alone, spread);
          // A sanity floor, not a measure: with the pages spread over three processes, hundreds of
          // commands and messages went through the store. Three isolated servers would not.
          expect(real.backplanes.reduce((n, bp) => n + bp.activity(), 0)).toBeGreaterThan(300);
        } finally {
          await real.close();
        }
      },
      120_000,
    );

    it("lets a page on another process join a room, hear it and be heard, and leaves no link behind", async () => {
      const real = await fabric(3);
      try {
        const { servers, settle } = real;
        const host = connect(servers[0]!, "HOST");
        create(host, "ROOM1");
        const guest = connect(servers[1]!, "GUEST");
        await settle();
        join(guest, "room1");
        await settle();
        expect(last(guest.all("joined"))).toMatchObject({
          room: "ROOM1",
          host: "HOST",
          isHost: false,
        });
        guest.say({ t: "ev", event: "garbage", payload: 3 });
        await settle();
        expect(last(host.all("ev"))).toMatchObject({ from: "GUEST", event: "garbage", payload: 3 });
        expect(servers[1]!.links()).toEqual({ remote: 1, attached: 0 });
        expect(servers[0]!.links()).toEqual({ remote: 0, attached: 1 });
        guest.link.close();
        host.link.close();
        await settle();
        for (const server of servers) expect(server.links()).toEqual({ remote: 0, attached: 0 });
      } finally {
        await real.close();
      }
    });

    it("adopts the rooms of a crashed process, and its players take their seats back through another", async () => {
      // A short heartbeat, so that the crash is noticed within the test; real processes use 10 s.
      const real = await fabric(3, { podTtlMs: 1200, beatMs: 200 });
      try {
        const { backplanes, servers, settle } = real;
        const [one, two, three] = servers as [
          (typeof servers)[number],
          (typeof servers)[number],
          (typeof servers)[number],
        ];
        const host = connect(one, "HOST");
        create(host, "ROOM1", { password: "secret" });
        const guest = connect(two, "GUEST");
        await settle();
        join(guest, "room1", { password: "secret" });
        await settle();
        host.say({
          t: "settings",
          settings: { submode: "endless", seed: 7, rows: 9 },
          password: "newpw",
        });
        guest.say({ t: "state", state: { ready: true } });
        await settle();

        backplanes[0]!.crash();
        await until(
          async () => (await backplanes[2]!.failover.deadPods(["pod-1"])).length === 1,
          10_000,
        );
        // The third process looks first and takes the room; the second one lets go of the guest.
        expect(await three.sweep()).toEqual({ adopted: 1, linksEnded: 0, attachedEnded: 0 });
        expect(await two.sweep()).toEqual({ adopted: 0, linksEnded: 1, attachedEnded: 0 });
        await settle();
        expect(three.roomCount()).toBe(1);
        expect(guest.closed).toBe(true);
        expect(three.seatsOf("ROOM1")?.map((seat) => [seat.id, seat.state.away])).toEqual([
          [player("HOST").id, true],
          [player("GUEST").id, true],
        ]);
        expect(three.publicRooms().rooms).toEqual([]);
        expect(await backplanes[1]!.findRoom("ROOM1")).toMatchObject({ owner: "pod-3" });

        // The pages reconnect to a process that is still there and join again.
        const host2 = connect(two, "HOST");
        const guest2 = connect(two, "GUEST");
        await settle();
        join(host2, "ROOM1", { password: "" });
        await settle();
        expect(last(host2.all("joined"))).toMatchObject({
          room: "ROOM1",
          isHost: true,
          seed: 7,
          settings: { submode: "endless", seed: 7, rows: 9 },
        });
        join(guest2, "ROOM1", { password: "newpw" });
        await settle();
        expect(last(guest2.all("joined"))).toMatchObject({ room: "ROOM1", isHost: false });
        host2.say({ t: "ev", event: "garbage", payload: 4 });
        await settle();
        expect(last(guest2.all("ev"))).toMatchObject({
          from: "HOST",
          event: "garbage",
          payload: 4,
        });
        // Nobody adopts a room twice, and nothing is left to find.
        expect(await two.sweep()).toEqual({ adopted: 0, linksEnded: 0, attachedEnded: 0 });
        expect(await three.sweep()).toEqual({ adopted: 0, linksEnded: 0, attachedEnded: 0 });
      } finally {
        await real.close();
      }
    }, 60_000);
  });
}
