/**
 * What every backplane must do, whatever it keeps the directory in. The memory backplane, the
 * same wrapped to answer with promises, and the Redis-compatible one (on Valkey and on Redis, in
 * `tests/server/backplane-redis.test.ts`) all run these.
 */
import { afterEach, describe, expect, it } from "vitest";
import type { Backplane, MaybeAsync, RoomListing } from "@tetrizz/protocol";

export const listing = (code: string, over: Partial<RoomListing> = {}): RoomListing => ({
  code,
  owner: "pod-a",
  visibility: "public",
  createdAt: 1000,
  locked: false,
  host: "ANA",
  players: 1,
  spectators: 0,
  mode: "battle",
  present: true,
  ...over,
});

/** A backplane for one test; `dispose` runs when the test is over. The pod is called `pod-a`. */
export type MadeBackplane = Backplane & { dispose?: () => Promise<void> };

export function backplaneContract(name: string, make: () => MaybeAsync<MadeBackplane>): void {
  describe(`backplane contract: ${name}`, () => {
    const made: MadeBackplane[] = [];
    afterEach(async () => {
      await Promise.all(made.splice(0).map((bp) => bp.dispose?.()));
    });
    const fresh = async (): Promise<Backplane> => {
      const bp = await make();
      made.push(bp);
      return bp;
    };
    it("gives a code to one claim only, and leaves the first listing alone", async () => {
      const bp = await fresh();
      expect(await bp.claimRoom(listing("ABCD", { host: "FIRST" }))).toBe(true);
      expect(await bp.claimRoom(listing("ABCD", { host: "SECOND", owner: "pod-b" }))).toBe(false);
      expect((await bp.findRoom("ABCD"))?.host).toBe("FIRST");
      expect(await bp.findRoom("NOPE")).toBeNull();
    });

    it("hands out copies, not the directory's own objects", async () => {
      const bp = await fresh();
      await bp.claimRoom(listing("ABCD"));
      const found = await bp.findRoom("ABCD");
      if (!found) throw new Error("missing");
      found.players = 99;
      expect((await bp.findRoom("ABCD"))?.players).toBe(1);
    });

    it("lets only the owner update or release a room", async () => {
      const bp = await fresh();
      await bp.claimRoom(listing("ABCD"));
      await bp.updateRoom(listing("ABCD", { owner: "pod-b", players: 4 }));
      expect((await bp.findRoom("ABCD"))?.players).toBe(1);
      await bp.updateRoom(listing("ABCD", { players: 3 }));
      expect((await bp.findRoom("ABCD"))?.players).toBe(3);
      await bp.updateRoom(listing("NOPE"));
      expect(await bp.findRoom("NOPE")).toBeNull();
      await bp.releaseRoom("ABCD", "pod-b");
      expect(await bp.findRoom("ABCD")).not.toBeNull();
      await bp.releaseRoom("ABCD", "pod-a");
      expect(await bp.findRoom("ABCD")).toBeNull();
      expect(await bp.claimRoom(listing("ABCD"))).toBe(true);
    });

    it("lists public rooms with someone in them, newest first, within the limit", async () => {
      const bp = await fresh();
      await bp.claimRoom(listing("A", { createdAt: 1 }));
      await bp.claimRoom(listing("B", { createdAt: 3 }));
      await bp.claimRoom(listing("C", { createdAt: 2, visibility: "private" }));
      await bp.claimRoom(listing("D", { createdAt: 4, present: false }));
      await bp.claimRoom(listing("E", { createdAt: 2 }));
      const all = await bp.publicRooms(10);
      expect(all.rooms.map((r) => r.code)).toEqual(["B", "E", "A"]);
      expect(all.total).toBe(3);
      const some = await bp.publicRooms(2);
      expect(some.rooms.map((r) => r.code)).toEqual(["B", "E"]);
      expect(some.total).toBe(3);
    });
  });
}
