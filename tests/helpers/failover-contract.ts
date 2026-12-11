/**
 * What every `Failover` must do, whatever keeps the directory. The in-process cluster and the
 * Redis-compatible backplane (on Valkey and on Redis) run these, so the room model can rely on one
 * behaviour. A "paused" process is one that looks stopped to the others (its heartbeat is gone) and
 * is still running: the case that makes `onLost` necessary.
 */
import { afterEach, describe, expect, it } from "vitest";
import type { Backplane, MaybeAsync, RoomListing, RoomSnapshot } from "@tetrizz/protocol";

export interface FailoverFabric {
  /** The backplane of one process; asking twice for one id gives the same one. */
  pod(id: string): MaybeAsync<Backplane>;
  /** Makes a process look stopped to the others, as a crash would, without stopping it. */
  pause(id: string): MaybeAsync<void>;
  dispose?(): Promise<void>;
}

const listing = (code: string, owner: string, over: Partial<RoomListing> = {}): RoomListing => ({
  code,
  owner,
  visibility: "public",
  createdAt: 1,
  locked: false,
  host: "H",
  players: 1,
  spectators: 0,
  mode: "",
  present: true,
  ...over,
});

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

export function failoverContract(name: string, make: () => MaybeAsync<FailoverFabric>): void {
  describe(`failover contract: ${name}`, () => {
    const made: FailoverFabric[] = [];
    afterEach(async () => {
      await Promise.all(made.splice(0).map((fabric) => fabric.dispose?.()));
    });
    /** Three processes, a, b and c, sharing one directory. */
    const fresh = async () => {
      const fabric = await make();
      made.push(fabric);
      const [a, b, c] = (await Promise.all(["a", "b", "c"].map((id) => fabric.pod(id)))) as [
        Backplane,
        Backplane,
        Backplane,
      ];
      const failover = (bp: Backplane) => {
        if (!bp.failover) throw new Error("no failover side");
        return bp.failover;
      };
      return { fabric, a, b, c, failover };
    };

    it("adopts exactly once, and only from a stopped owner", async () => {
      const { fabric, a, b, c, failover } = await fresh();
      await a.claimRoom(listing("X", "a"));
      await failover(a).saveSnapshot("X", "a", snapshot("X"));
      // An owner that is alive is not adopted from.
      expect(await failover(b).adoptRoom("X", "a")).toBeNull();
      expect(await failover(b).orphans(10)).toEqual([]);
      expect(await failover(b).deadPods(["a", "b", "c"])).toEqual([]);

      await fabric.pause("a");
      expect(await failover(b).deadPods(["a", "b", "c"])).toEqual(["a"]);
      expect(await failover(b).orphans(10)).toEqual([{ code: "X", owner: "a" }]);
      expect(await failover(b).adoptRoom("X", "a")).toMatchObject({ code: "X", hostId: "H" });
      expect(await failover(c).adoptRoom("X", "a")).toBeNull();
      expect(await c.findRoom("X")).toMatchObject({ owner: "b" });
      expect(await failover(b).orphans(10)).toEqual([]);
    });

    it("counts a process nobody has heard of as stopped", async () => {
      const { b, failover } = await fresh();
      expect(await failover(b).deadPods(["ghost", "b"])).toEqual(["ghost"]);
      expect(await failover(b).deadPods([])).toEqual([]);
    });

    it("keeps the room's snapshot and its place in the directory through an adoption", async () => {
      const { fabric, a, b, c, failover } = await fresh();
      await a.claimRoom(listing("X", "a", { host: "ANA" }));
      await failover(a).saveSnapshot("X", "a", snapshot("X", { seed: 42, password: "hash" }));
      await fabric.pause("a");
      expect(await failover(b).adoptRoom("X", "a")).toMatchObject({ seed: 42, password: "hash" });
      // The room is the adopter's now: it is its to change, and its death leaves the room for a third.
      expect(await c.findRoom("X")).toMatchObject({ owner: "b", host: "ANA" });
      await b.updateRoom(listing("X", "b", { players: 3 }));
      expect(await c.findRoom("X")).toMatchObject({ owner: "b", players: 3 });
      await fabric.pause("b");
      expect(await failover(c).orphans(10)).toEqual([{ code: "X", owner: "b" }]);
      expect(await failover(c).adoptRoom("X", "b")).toMatchObject({ seed: 42, password: "hash" });
      expect(await c.findRoom("X")).toMatchObject({ owner: "c" });
    });

    it("does not leave an adopted room on the public list for a moment with nobody in it", async () => {
      const { fabric, a, b, failover } = await fresh();
      await a.claimRoom(listing("X", "a"));
      await failover(a).saveSnapshot("X", "a", snapshot("X"));
      expect((await b.publicRooms(10)).total).toBe(1);
      await fabric.pause("a");
      await failover(b).adoptRoom("X", "a");
      expect((await b.publicRooms(10)).rooms.map((r) => r.code)).not.toContain("X");
    });

    it("refuses a snapshot from a process that is not the owner", async () => {
      const { fabric, a, b, failover } = await fresh();
      await a.claimRoom(listing("X", "a"));
      await failover(b).saveSnapshot("X", "b", snapshot("X"));
      await fabric.pause("a");
      // Nothing was stored, so the room cannot be run, and the code is freed.
      expect(await failover(b).adoptRoom("X", "a")).toBeNull();
      expect(await b.findRoom("X")).toBeNull();
      expect(await failover(b).orphans(10)).toEqual([]);
    });

    it("does not offer a room that was released", async () => {
      const { fabric, a, b, failover } = await fresh();
      await a.claimRoom(listing("X", "a"));
      await failover(a).saveSnapshot("X", "a", snapshot("X"));
      await a.releaseRoom("X", "a");
      await fabric.pause("a");
      expect(await failover(b).orphans(10)).toEqual([]);
      expect(await failover(b).adoptRoom("X", "a")).toBeNull();
      // A snapshot saved for a room that is gone is not kept.
      await failover(a).saveSnapshot("X", "a", snapshot("X"));
      expect(await a.claimRoom(listing("X", "b"))).toBe(true);
      await fabric.pause("b");
      expect(await failover(b).adoptRoom("X", "b")).toBeNull();
    });

    it("limits what one look at the orphans returns", async () => {
      const { fabric, a, b, failover } = await fresh();
      for (const code of ["R1", "R2", "R3", "R4"]) {
        await a.claimRoom(listing(code, "a"));
        await failover(a).saveSnapshot(code, "a", snapshot(code));
      }
      await fabric.pause("a");
      expect(await failover(b).orphans(2)).toHaveLength(2);
      expect(await failover(b).orphans(10)).toHaveLength(4);
      expect(await failover(b).orphans(0)).toEqual([]);
    });

    it("gives each room to one of two processes that adopt it at the same moment", async () => {
      const { fabric, a, b, c, failover } = await fresh();
      const codes = Array.from({ length: 25 }, (_, i) => `RACE${i}`);
      for (const code of codes) {
        await a.claimRoom(listing(code, "a"));
        await failover(a).saveSnapshot(code, "a", snapshot(code));
      }
      await fabric.pause("a");
      for (const code of codes) {
        const [fromB, fromC] = await Promise.all([
          failover(b).adoptRoom(code, "a"),
          failover(c).adoptRoom(code, "a"),
        ]);
        expect([fromB, fromC].filter(Boolean)).toHaveLength(1);
        expect((await a.findRoom(code))?.owner).toBe(fromB ? "b" : "c");
      }
    });

    it("tells a process that was only paused, once, that its room was adopted", async () => {
      const { fabric, a, b, failover } = await fresh();
      const lost: string[] = [];
      failover(a).onLost((code) => void lost.push(code));
      await a.claimRoom(listing("X", "a"));
      await failover(a).saveSnapshot("X", "a", snapshot("X"));
      await fabric.pause("a");
      await failover(b).adoptRoom("X", "a");
      expect(lost).toEqual([]);

      // Its next change finds out; the room it still runs does not touch the new owner's.
      await a.updateRoom(listing("X", "a", { players: 9 }));
      expect(lost).toEqual(["X"]);
      await a.updateRoom(listing("X", "a", { players: 8 }));
      await failover(a).saveSnapshot("X", "a", snapshot("X", { seed: 9 }));
      await a.releaseRoom("X", "a");
      expect(lost).toEqual(["X"]);
      expect(await b.findRoom("X")).toMatchObject({ owner: "b", players: 1 });
      expect(await failover(b).adoptRoom("X", "a")).toBeNull();
    });

    it("tells it through a snapshot too, and not about a room it never held", async () => {
      const { fabric, a, b, failover } = await fresh();
      const lostA: string[] = [];
      const lostB: string[] = [];
      failover(a).onLost((code) => void lostA.push(code));
      failover(b).onLost((code) => void lostB.push(code));
      await a.claimRoom(listing("X", "a"));
      await failover(a).saveSnapshot("X", "a", snapshot("X"));
      // b never held X: a snapshot it tries to save for it is refused and tells nobody anything.
      await failover(b).saveSnapshot("X", "b", snapshot("X"));
      expect(lostB).toEqual([]);
      await fabric.pause("a");
      await failover(b).adoptRoom("X", "a");
      await failover(a).saveSnapshot("X", "a", snapshot("X", { seed: 5 }));
      expect(lostA).toEqual(["X"]);
      expect(lostB).toEqual([]);
    });
  });
}
