/** The wait for a database that is still starting (apps/server/src/db/connect-retry.ts). */
import { describe, expect, it } from "vitest";
import { loadConfig } from "../../apps/server/src/config";
import {
  DatabaseUnavailableError,
  isTransientConnectionError,
  openWithRetry,
  reasonOf,
} from "../../apps/server/src/db/connect-retry";

const withCode = (code: string, message = ""): Error => Object.assign(new Error(message), { code });

/** A clock and a sleep that only move when the code under test waits. */
function fakeTime() {
  let now = 1_000_000;
  const waits: number[] = [];
  return {
    waits,
    clock: () => now,
    sleep: async (ms: number) => {
      waits.push(ms);
      now += ms;
    },
    spend: (ms: number) => {
      now += ms;
    },
  };
}

describe("which errors are worth waiting for", () => {
  it("waits for a refused or reset connection and for names that do not resolve yet", () => {
    for (const code of ["ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN"]) {
      expect(isTransientConnectionError(withCode(code, "connect failed")), code).toBe(true);
    }
  });

  it("waits for a PostgreSQL that is starting up, shutting down or full", () => {
    expect(
      isTransientConnectionError(withCode("57P03", "the database system is starting up")),
    ).toBe(true);
    expect(isTransientConnectionError(withCode("57P01"))).toBe(true);
    expect(isTransientConnectionError(withCode("53300"))).toBe(true);
    expect(isTransientConnectionError(withCode("08006"))).toBe(true);
  });

  it("waits for the errors `pg` raises without a code", () => {
    expect(isTransientConnectionError(new Error("Connection terminated unexpectedly"))).toBe(true);
    expect(
      isTransientConnectionError(new Error("Connection terminated due to connection timeout")),
    ).toBe(true);
  });

  it("waits when every address Node tried was refused, not when only some were", () => {
    const refused = Object.assign(
      new AggregateError([withCode("ECONNREFUSED"), withCode("ECONNREFUSED")]),
      {},
    );
    expect(isTransientConnectionError(refused)).toBe(true);
    const mixed = new AggregateError([withCode("ECONNREFUSED"), withCode("28P01", "bad password")]);
    expect(isTransientConnectionError(mixed)).toBe(false);
  });

  it("does not wait for what waiting will not cure", () => {
    expect(isTransientConnectionError(withCode("28P01", "password authentication failed"))).toBe(
      false,
    );
    expect(isTransientConnectionError(withCode("3D000", 'database "tz" does not exist'))).toBe(
      false,
    );
    expect(isTransientConnectionError(withCode("42P01", "relation does not exist"))).toBe(false);
    expect(isTransientConnectionError(new Error("migration versions must run 1, 2, 3"))).toBe(
      false,
    );
    expect(isTransientConnectionError("ECONNREFUSED")).toBe(false);
    expect(isTransientConnectionError(null)).toBe(false);
  });
});

describe("openWithRetry", () => {
  it("opens at once when the database is there, without a wait", async () => {
    const time = fakeTime();
    const result = await openWithRetry(async () => "open", { timeoutMs: 60_000, ...time });
    expect(result).toBe("open");
    expect(time.waits).toEqual([]);
  });

  it("tries again with a growing wait until the database answers", async () => {
    const time = fakeTime();
    const events: number[] = [];
    let calls = 0;
    const result = await openWithRetry(
      async () => {
        calls++;
        if (calls < 5) throw withCode("ECONNREFUSED", "connect ECONNREFUSED 10.0.0.9:5432");
        return calls;
      },
      { timeoutMs: 60_000, ...time, onRetry: (e) => events.push(e.attempt) },
    );
    expect(result).toBe(5);
    expect(time.waits).toEqual([500, 1000, 2000, 4000]);
    expect(events).toEqual([1, 2, 3, 4]);
  });

  it("caps the wait between two tries", async () => {
    const time = fakeTime();
    let calls = 0;
    await openWithRetry(
      async () => {
        if (++calls < 9) throw withCode("ECONNREFUSED");
        return true;
      },
      { timeoutMs: 600_000, ...time },
    );
    expect(Math.max(...time.waits)).toBe(5_000);
  });

  it("gives up when the time is up and says how long it waited and what the last answer was", async () => {
    const time = fakeTime();
    const failure = openWithRetry(
      async () => {
        throw withCode("ECONNREFUSED", "connect ECONNREFUSED 10.0.0.9:5432");
      },
      { timeoutMs: 10_000, ...time },
    );
    const error = await failure.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DatabaseUnavailableError);
    const message = (error as Error).message;
    expect(message).toContain("did not answer for 10 s");
    expect(message).toContain("ECONNREFUSED");
    // The last wait is cut so the total does not run over the time given.
    expect(time.waits.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(10_000);
  });

  it("stops at once for an error waiting will not cure, with that error itself", async () => {
    const time = fakeTime();
    const wrong = withCode("28P01", 'password authentication failed for user "tz"');
    await expect(
      openWithRetry(async () => Promise.reject(wrong), { timeoutMs: 60_000, ...time }),
    ).rejects.toBe(wrong);
    expect(time.waits).toEqual([]);
  });

  it("with no time given tries once, as the server did before", async () => {
    const time = fakeTime();
    let calls = 0;
    const refused = withCode("ECONNREFUSED");
    await expect(
      openWithRetry(
        async () => {
          calls++;
          throw refused;
        },
        { timeoutMs: 0, ...time },
      ),
    ).rejects.toBe(refused);
    expect(calls).toBe(1);
    expect(time.waits).toEqual([]);
  });

  it("counts a slow attempt against the time (a connection that hangs before it fails)", async () => {
    const time = fakeTime();
    let calls = 0;
    const error = await openWithRetry(
      async () => {
        calls++;
        time.spend(8_000);
        throw withCode("ETIMEDOUT");
      },
      { timeoutMs: 20_000, ...time },
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DatabaseUnavailableError);
    expect(calls).toBeLessThanOrEqual(3);
  });
});

describe("reasonOf", () => {
  it("names the code and the message, and looks inside an empty aggregate error", () => {
    expect(reasonOf(withCode("ECONNREFUSED", "connect ECONNREFUSED 127.0.0.1:5432"))).toBe(
      "connect ECONNREFUSED 127.0.0.1:5432",
    );
    expect(reasonOf(withCode("57P03", "the database system is starting up"))).toBe(
      "57P03: the database system is starting up",
    );
    expect(
      reasonOf(new AggregateError([withCode("ECONNREFUSED", "connect ECONNREFUSED ::1:5432")])),
    ).toContain("ECONNREFUSED");
  });
});

describe("the DB_CONNECT_TIMEOUT_SECONDS setting", () => {
  const pg = { DB_DRIVER: "postgres", DATABASE_URL: "postgresql://u:p@db:5432/tz" };
  const waitOf = (extra: Record<string, string>) => {
    const { config, problems } = loadConfig({ ...pg, ...extra });
    const db = config.database;
    return { problems, ms: db.driver === "postgres" ? db.connectTimeoutMs : null };
  };

  it("waits 120 seconds unless told otherwise", () => {
    expect(waitOf({})).toEqual({ problems: [], ms: 120_000 });
  });

  it("takes seconds, with 0 for no wait and 600 as the most", () => {
    expect(waitOf({ DB_CONNECT_TIMEOUT_SECONDS: "0" })).toEqual({ problems: [], ms: 0 });
    expect(waitOf({ DB_CONNECT_TIMEOUT_SECONDS: "600" })).toEqual({ problems: [], ms: 600_000 });
  });

  it("refuses a number out of range or not whole", () => {
    expect(waitOf({ DB_CONNECT_TIMEOUT_SECONDS: "601" }).problems.join()).toContain(
      "DB_CONNECT_TIMEOUT_SECONDS must be a whole number from 0 to 600",
    );
    expect(waitOf({ DB_CONNECT_TIMEOUT_SECONDS: "1.5" }).problems.length).toBe(1);
  });
});
