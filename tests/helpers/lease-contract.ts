/**
 * What every `LeaseStore` must do, whatever keeps the leases. The in-memory store and the
 * Redis-compatible one (on Valkey and on Redis) run these, so the server can rely on one behaviour.
 */
import { afterEach, describe, expect, it } from "vitest";
import type { LeaseStore } from "@tetrizz/protocol";

export interface LeaseFabric {
  store: LeaseStore;
  /** Lets this many milliseconds go by: a real wait, or a clock that is moved on. */
  pass(ms: number): Promise<void> | void;
  dispose?(): Promise<void>;
}

export function leaseContract(label: string, make: () => Promise<LeaseFabric> | LeaseFabric): void {
  describe(`lease store: ${label}`, () => {
    let fabric: LeaseFabric | null = null;
    const open = async (): Promise<LeaseFabric> => (fabric ??= await make());
    afterEach(async () => {
      await fabric?.dispose?.();
      fabric = null;
    });

    it("gives a free lease to the first holder only, and holds it for that holder", async () => {
      const { store } = await open();
      expect(await store.acquire("job", "a", 5_000)).toBe(true);
      expect(await store.acquire("job", "b", 5_000)).toBe(false);
      // The holder asking again still has it.
      expect(await store.acquire("job", "a", 5_000)).toBe(true);
      expect(await store.acquire("job", "b", 5_000)).toBe(false);
    });

    it("keeps one lease apart from another", async () => {
      const { store } = await open();
      expect(await store.acquire("one", "a", 5_000)).toBe(true);
      expect(await store.acquire("two", "b", 5_000)).toBe(true);
      expect(await store.acquire("two", "a", 5_000)).toBe(false);
      expect(await store.acquire("one", "b", 5_000)).toBe(false);
    });

    it("frees a lease that nobody renews once its lifetime is over", async () => {
      const { store, pass } = await open();
      expect(await store.acquire("job", "a", 300)).toBe(true);
      await pass(150);
      expect(await store.acquire("job", "b", 300)).toBe(false);
      await pass(300);
      expect(await store.acquire("job", "b", 300)).toBe(true);
      // The old holder finds it gone and is refused now.
      expect(await store.acquire("job", "a", 300)).toBe(false);
    });

    it("lets the holder extend its lease from the moment it asks", async () => {
      const { store, pass } = await open();
      expect(await store.acquire("job", "a", 400)).toBe(true);
      await pass(250);
      expect(await store.acquire("job", "a", 400)).toBe(true);
      await pass(250);
      // 500 ms after the first call, but only 250 after the renewal: still held.
      expect(await store.acquire("job", "b", 400)).toBe(false);
      await pass(400);
      expect(await store.acquire("job", "b", 400)).toBe(true);
    });

    it("frees a lease for its holder at once, and for nobody else", async () => {
      const { store } = await open();
      await store.acquire("job", "a", 5_000);
      await store.release("job", "b");
      expect(await store.acquire("job", "b", 5_000)).toBe(false);
      await store.release("job", "a");
      expect(await store.acquire("job", "b", 5_000)).toBe(true);
      // A free lease and one held by another are both left alone.
      await store.release("nothing", "a");
      await store.release("job", "a");
      expect(await store.acquire("job", "b", 5_000)).toBe(true);
    });

    it("gives one of many simultaneous holders the lease", async () => {
      const { store } = await open();
      const holders = Array.from({ length: 20 }, (_, i) => `pod-${i}`);
      const answers = await Promise.all(holders.map((id) => store.acquire("job", id, 5_000)));
      expect(answers.filter(Boolean)).toHaveLength(1);
      const winner = holders[answers.indexOf(true)] as string;
      expect(await store.acquire("job", winner, 5_000)).toBe(true);
    });
  });
}
