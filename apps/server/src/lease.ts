/**
 * A lease this process keeps trying to hold, so that a job runs on one process at a time.
 *
 * Every `everyMs` the process asks the store to take the lease or to extend its own. `held()` is
 * true only while the last successful answer is still inside its lifetime, counted from the moment
 * the question was sent, so a process that cannot reach the store stops considering itself the
 * holder before the store frees the lease for somebody else. It never decides on its own that
 * nobody holds the lease: a store that does not answer changes nothing until the lifetime is over.
 *
 * Two processes can both run a job for a moment (the old holder's last run overlaps the new
 * holder's first one), which is why the jobs that use a lease must be safe to repeat.
 */
import type { LeaseStore } from "@tetrizz/protocol";

/** The longest `stop` waits for the store to take the lease back. */
const RELEASE_WAIT_MS = 3_000;
/** The shortest pause between two attempts. */
const MIN_EVERY_MS = 250;

/** Which lease to hold and in what store. */
export interface LeaseOptions {
  name: string;
  store: LeaseStore;
  /** Who holds it: this process's id. */
  holder: string;
  /** How long the lease lives without a renewal. */
  ttlMs: number;
  /** How often to take or renew; a third of the lifetime by default. */
  everyMs?: number;
  clock?: () => number;
  /** This process holds the lease now and did not a moment ago. */
  onAcquire?: () => void;
  /** This process no longer holds it: another one does, the store could not be asked in time, or it stopped. */
  onLose?: () => void;
  /** The store could not be asked. */
  onProblem?: (error: unknown) => void;
}

/** How a lease has fared. */
export interface LeaseStats {
  name: string;
  held: boolean;
  acquired: number;
  lost: number;
  failed: number;
}

/** One lease this process tries to hold. */
export interface Lease {
  readonly name: string;
  /** Tries at once and then every `everyMs`. */
  start(): void;
  /** One attempt now (the timer calls it); concurrent calls share the attempt that is running. */
  tick(): Promise<void>;
  /** Whether this process holds the lease right now, judged by the clock and not by the store. */
  held(): boolean;
  /** Stops trying and gives the lease back, waiting for the store for a few seconds at most. */
  stop(): Promise<void>;
  stats(): LeaseStats;
}

/** Creates the lease; `start` begins trying. */
export function createLease(options: LeaseOptions): Lease {
  const { name, store, holder, ttlMs } = options;
  const clock = options.clock ?? ((): number => Date.now());
  const everyMs = Math.max(MIN_EVERY_MS, options.everyMs ?? Math.floor(ttlMs / 3));
  let heldUntil = 0;
  /** Whether `onAcquire` was called and `onLose` was not yet. */
  let announced = false;
  let stopped = false;
  let tried = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  let running: Promise<void> | null = null;
  const counts = { acquired: 0, lost: 0, failed: 0 };

  const holds = (): boolean => clock() < heldUntil;

  function settle(): void {
    if (announced && !holds()) {
      announced = false;
      counts.lost++;
      options.onLose?.();
    }
  }

  async function attempt(): Promise<void> {
    // The lifetime counts from before the question is sent: a slow answer must not stretch it.
    const asked = clock();
    tried = true;
    try {
      const got = await store.acquire(name, holder, ttlMs);
      if (stopped) return;
      if (got) {
        heldUntil = asked + ttlMs;
        if (!announced) {
          announced = true;
          counts.acquired++;
          options.onAcquire?.();
        }
      } else heldUntil = 0;
    } catch (error) {
      counts.failed++;
      options.onProblem?.(error);
    }
    settle();
  }

  const lease: Lease = {
    name,
    start() {
      if (timer || stopped) return;
      timer = setInterval(() => void lease.tick(), everyMs);
      timer.unref();
      void lease.tick();
    },
    tick() {
      if (stopped) return Promise.resolve();
      running ??= attempt().finally(() => {
        running = null;
      });
      return running;
    },
    held: () => !stopped && holds(),
    async stop() {
      if (stopped) return;
      stopped = true;
      if (timer) clearInterval(timer);
      timer = null;
      await running;
      heldUntil = 0;
      settle();
      if (!tried) return;
      // Free it for the next holder; if the store cannot be reached the lifetime does the same.
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          Promise.resolve(store.release(name, holder)),
          new Promise<void>((resolve) => {
            timeout = setTimeout(resolve, RELEASE_WAIT_MS);
            timeout.unref();
          }),
        ]);
      } catch (error) {
        counts.failed++;
        options.onProblem?.(error);
      } finally {
        clearTimeout(timeout);
      }
    },
    stats: () => ({ name, held: lease.held(), ...counts }),
  };
  return lease;
}
