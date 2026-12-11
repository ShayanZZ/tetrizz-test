import { describe, expect, it } from "vitest";
import {
  PERSIST_RETRY_MS,
  requestPersistentStorage,
  type PersistDeps,
  type StorageManagerLike,
} from "../../apps/web/src/core/persistent-storage";

function setup(storage: StorageManagerLike | undefined, last = 0, now = 5_000_000_000) {
  const record = { persistCalls: 0, attempts: [] as number[] };
  const deps: PersistDeps = {
    storage,
    lastAttempt: () => last,
    recordAttempt: (at) => void record.attempts.push(at),
    now: () => now,
  };
  return { deps, record };
}

const manager = (answer: boolean, already = false): StorageManagerLike & { calls: number } => {
  const m = {
    calls: 0,
    persisted: async () => already,
    persist: async () => {
      m.calls++;
      return answer;
    },
  };
  return m;
};

describe("requestPersistentStorage", () => {
  it("does nothing where the browser has no storage manager", async () => {
    expect(await requestPersistentStorage(setup(undefined).deps)).toBe("unsupported");
    expect(await requestPersistentStorage(setup({}).deps)).toBe("unsupported");
  });

  it("does not ask when storage is already persistent", async () => {
    const m = manager(true, true);
    const { deps, record } = setup(m);
    expect(await requestPersistentStorage(deps)).toBe("already");
    expect(m.calls).toBe(0);
    expect(record.attempts).toEqual([]);
  });

  it("asks once and records when", async () => {
    const m = manager(true);
    const { deps, record } = setup(m);
    expect(await requestPersistentStorage(deps)).toBe("granted");
    expect(m.calls).toBe(1);
    expect(record.attempts).toEqual([5_000_000_000]);
  });

  it("reports a refusal and records the attempt", async () => {
    const m = manager(false);
    const { deps, record } = setup(m);
    expect(await requestPersistentStorage(deps)).toBe("denied");
    expect(record.attempts).toHaveLength(1);
  });

  it("does not ask again within the retry period", async () => {
    const m = manager(true);
    const now = 5_000_000_000;
    const { deps } = setup(m, now - PERSIST_RETRY_MS + 1000, now);
    expect(await requestPersistentStorage(deps)).toBe("recent");
    expect(m.calls).toBe(0);
  });

  it("asks again after the retry period", async () => {
    const m = manager(true);
    const now = 5_000_000_000;
    const { deps } = setup(m, now - PERSIST_RETRY_MS - 1, now);
    expect(await requestPersistentStorage(deps)).toBe("granted");
    expect(m.calls).toBe(1);
  });

  it("asks again when the recorded time is in the future (clock set back)", async () => {
    const m = manager(true);
    const { deps } = setup(m, 9_000_000_000, 5_000_000_000);
    expect(await requestPersistentStorage(deps)).toBe("granted");
  });

  it("returns an error outcome instead of throwing", async () => {
    const broken: StorageManagerLike = {
      persisted: async () => false,
      persist: async () => {
        throw new Error("blocked");
      },
    };
    expect(await requestPersistentStorage(setup(broken).deps)).toBe("error");
  });
});
