/** The lease a process keeps (`createLease`) and the in-memory lease store behind the contract. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryLeaseStore, type LeaseStore } from "@tetrizz/protocol";
import { createLease, type LeaseOptions } from "../../apps/server/src/lease";
import { leaseContract } from "../helpers/lease-contract";

leaseContract("in memory", () => {
  const time = { now: 1_000 };
  return {
    store: createMemoryLeaseStore(() => time.now),
    pass: (ms) => {
      time.now += ms;
    },
  };
});

afterEach(() => vi.useRealTimers());

/** A store that answers from a script and a clock the test moves. */
function fixture(over: Partial<LeaseOptions> = {}) {
  const time = { now: 10_000 };
  const memory = createMemoryLeaseStore(() => time.now);
  const state = { down: false, delay: 0, asked: 0, released: 0 };
  const store: LeaseStore = {
    async acquire(name, holder, ttlMs) {
      state.asked++;
      if (state.down) throw new Error("store down");
      const answer = await memory.acquire(name, holder, ttlMs);
      time.now += state.delay;
      return answer;
    },
    async release(name, holder) {
      state.released++;
      if (state.down) throw new Error("store down");
      await memory.release(name, holder);
    },
  };
  const events: string[] = [];
  const lease = createLease({
    name: "job",
    store,
    holder: "me",
    ttlMs: 6_000,
    clock: () => time.now,
    onAcquire: () => events.push("acquire"),
    onLose: () => events.push("lose"),
    onProblem: () => events.push("problem"),
    ...over,
  });
  return { time, memory, state, events, lease };
}

describe("createLease", () => {
  it("takes a free lease at the first try, tells once, and renews without telling again", async () => {
    const { lease, events, time } = fixture();
    expect(lease.held()).toBe(false);
    await lease.tick();
    expect(lease.held()).toBe(true);
    time.now += 2_000;
    await lease.tick();
    time.now += 2_000;
    await lease.tick();
    expect(events).toEqual(["acquire"]);
    expect(lease.stats()).toMatchObject({ held: true, acquired: 1, lost: 0, failed: 0 });
  });

  it("is refused while another process holds it, and takes it once that one lets go", async () => {
    const { lease, memory, events, time } = fixture();
    await memory.acquire("job", "other", 6_000);
    await lease.tick();
    expect(lease.held()).toBe(false);
    expect(events).toEqual([]);
    time.now += 6_000;
    await lease.tick();
    expect(lease.held()).toBe(true);
    expect(events).toEqual(["acquire"]);
  });

  it("stops holding the moment the store says another process has it", async () => {
    const { lease, memory, events, time } = fixture();
    await lease.tick();
    // The lease ran out unseen (a long pause) and another process took it.
    time.now += 6_500;
    await memory.acquire("job", "other", 6_000);
    expect(lease.held()).toBe(false);
    await lease.tick();
    expect(lease.held()).toBe(false);
    expect(events).toEqual(["acquire", "lose"]);
    expect(lease.stats()).toMatchObject({ acquired: 1, lost: 1 });
  });

  it("keeps holding through a store that cannot be asked until its own lifetime is over", async () => {
    const { lease, state, events, time } = fixture();
    await lease.tick();
    state.down = true;
    time.now += 2_000;
    await lease.tick();
    time.now += 2_000;
    await lease.tick();
    expect(lease.held()).toBe(true);
    expect(events).toEqual(["acquire", "problem", "problem"]);
    // 6 s after the last good question: the store may have given it to someone else.
    time.now += 2_000;
    expect(lease.held()).toBe(false);
    await lease.tick();
    expect(events.at(-1)).toBe("lose");
    expect(lease.stats()).toMatchObject({ failed: 3, lost: 1 });
    // The store comes back and nobody took it: it is held again.
    state.down = false;
    await lease.tick();
    expect(lease.held()).toBe(true);
    expect(events.filter((e) => e === "acquire")).toHaveLength(2);
  });

  it("counts the lifetime from before the question, so a slow answer does not stretch it", async () => {
    const { lease, state, time } = fixture();
    state.delay = 4_000;
    const asked = time.now;
    await lease.tick();
    expect(time.now).toBe(asked + 4_000);
    expect(lease.held()).toBe(true);
    time.now = asked + 5_999;
    expect(lease.held()).toBe(true);
    time.now = asked + 6_000;
    expect(lease.held()).toBe(false);
  });

  it("answers concurrent attempts with one question", async () => {
    const { lease, state } = fixture();
    await Promise.all([lease.tick(), lease.tick(), lease.tick()]);
    expect(state.asked).toBe(1);
    await lease.tick();
    expect(state.asked).toBe(2);
  });

  it("gives the lease back when it stops, so the next process takes it at once", async () => {
    const { lease, memory, events, state } = fixture();
    await lease.tick();
    await lease.stop();
    expect(lease.held()).toBe(false);
    expect(events).toEqual(["acquire", "lose"]);
    expect(await memory.acquire("job", "other", 6_000)).toBe(true);
    // Stopping twice, and trying after a stop, do nothing.
    await lease.stop();
    await lease.tick();
    expect(state.released).toBe(1);
    expect(state.asked).toBe(1);
  });

  it("does not take the lease that an attempt in flight would have won once it has stopped", async () => {
    const { lease, memory } = fixture();
    const attempt = lease.tick();
    await lease.stop();
    await attempt;
    expect(lease.held()).toBe(false);
    expect(await memory.acquire("job", "other", 6_000)).toBe(true);
  });

  it("asks the store to release only when it ever asked", async () => {
    const { lease, state } = fixture();
    await lease.stop();
    expect(state.released).toBe(0);
  });

  it("stops within a few seconds even when the store never answers the release", async () => {
    vi.useFakeTimers();
    const store: LeaseStore = {
      acquire: () => true,
      release: () => new Promise<void>(() => {}),
    };
    const lease = createLease({ name: "job", store, holder: "me", ttlMs: 6_000 });
    await lease.tick();
    expect(lease.held()).toBe(true);
    let done = false;
    const stopping = lease.stop().then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(2_900);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    await stopping;
    expect(done).toBe(true);
  });

  it("reports a release that fails and still stops", async () => {
    const { lease, state, events } = fixture();
    await lease.tick();
    state.down = true;
    await lease.stop();
    expect(events).toEqual(["acquire", "lose", "problem"]);
    expect(lease.held()).toBe(false);
  });

  it("tries at once when started, then every third of the lifetime, and not after it stops", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    const memory = createMemoryLeaseStore();
    let asked = 0;
    const store: LeaseStore = {
      acquire: (name, holder, ttl) => {
        asked++;
        return memory.acquire(name, holder, ttl);
      },
      release: (name, holder) => memory.release(name, holder),
    };
    const lease = createLease({ name: "job", store, holder: "me", ttlMs: 6_000 });
    lease.start();
    lease.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(asked).toBe(1);
    expect(lease.held()).toBe(true);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(asked).toBe(2);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(asked).toBe(7);
    expect(lease.held()).toBe(true);
    await lease.stop();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(asked).toBe(7);
  });

  it("never tries more often than every quarter second", async () => {
    vi.useFakeTimers();
    const memory = createMemoryLeaseStore();
    let asked = 0;
    const store: LeaseStore = {
      acquire: (name, holder, ttl) => {
        asked++;
        return memory.acquire(name, holder, ttl);
      },
      release: () => {},
    };
    const lease = createLease({ name: "job", store, holder: "me", ttlMs: 300 });
    lease.start();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(asked).toBeLessThanOrEqual(5);
    await lease.stop();
  });
});
