/**
 * The server's start with a PostgreSQL that is not there yet (Phase 8g-8c). Before, the first refused
 * connection ended the process and the platform started it again, which showed on a fresh Kubernetes
 * install as three restarts of every pod. Now `createServerApp` waits (DB_CONNECT_TIMEOUT_SECONDS).
 *
 * The first tests need no database: they point at a port nobody listens on. The last one needs a
 * PostgreSQL (`TEST_POSTGRES_URL`, as the contract tests do): a small relay stands in front of it and only
 * starts to listen on the third wait, so the first attempts are refused and the later one gets through.
 */
import net from "node:net";
import pg from "pg";
import { afterEach, describe, expect, it } from "vitest";
import { createServerApp, type ServerApp } from "../../apps/server/src/app";
import { loadConfig, type ServerConfig } from "../../apps/server/src/config";
import { DatabaseUnavailableError } from "../../apps/server/src/db/connect-retry";

const POSTGRES_URL = process.env.TEST_POSTGRES_URL;

/** A port that was free a moment ago, so that a connection to it is refused. */
async function closedPort(): Promise<number> {
  const probe = net.createServer();
  await new Promise<void>((done) => probe.listen(0, "127.0.0.1", done));
  const { port } = probe.address() as net.AddressInfo;
  await new Promise<void>((done) => probe.close(() => done()));
  return port;
}

const configFor = (env: Record<string, string>): ServerConfig => {
  const { config, problems } = loadConfig({ LOG_LEVEL: "silent", PORT: "0", ...env });
  expect(problems).toEqual([]);
  return { ...config, statsLogMs: 0 };
};

/** Time that moves only when the server waits. */
function fakeTime() {
  let now = Date.parse("2026-12-20T10:00:00Z");
  const waits: number[] = [];
  return {
    waits,
    clock: () => now,
    sleep: async (ms: number) => {
      waits.push(ms);
      now += ms;
    },
  };
}

const apps: ServerApp[] = [];
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await app.shutdown().catch(() => {});
  for (const cleanup of cleanups.splice(0)) await cleanup().catch(() => {});
});

describe("the start waits for PostgreSQL", () => {
  it("gives up after the time it was given, and says so", async () => {
    const port = await closedPort();
    const time = fakeTime();
    const config = configFor({
      DB_DRIVER: "postgres",
      DATABASE_URL: `postgres://u:p@127.0.0.1:${port}/tz`,
      DB_CONNECT_TIMEOUT_SECONDS: "20",
    });
    const error = await createServerApp(config, { ...time }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DatabaseUnavailableError);
    expect((error as Error).message).toContain("did not answer for 20 s");
    expect((error as Error).message).toContain("ECONNREFUSED");
    // Never the address with its password.
    expect((error as Error).message).not.toContain("u:p@");
    expect(time.waits.length).toBeGreaterThanOrEqual(3);
    expect(time.waits.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(20_000);
  });

  it("with the wait switched off stops at the first refusal, as it did before", async () => {
    const port = await closedPort();
    const time = fakeTime();
    const config = configFor({
      DB_DRIVER: "postgres",
      DATABASE_URL: `postgres://u:p@127.0.0.1:${port}/tz`,
      DB_CONNECT_TIMEOUT_SECONDS: "0",
    });
    const error = await createServerApp(config, { ...time }).catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(DatabaseUnavailableError);
    expect((error as Error).message).toContain("ECONNREFUSED");
    expect(time.waits).toEqual([]);
  });

  it("does not wait for a SQLite file that cannot be opened", async () => {
    const time = fakeTime();
    const config = configFor({ DB_DRIVER: "sqlite", SQLITE_PATH: "/proc/no/such/dir/tz.db" });
    await expect(createServerApp(config, { ...time })).rejects.toThrow();
    expect(time.waits).toEqual([]);
  });

  it.skipIf(!POSTGRES_URL)("starts once the database answers, after refused attempts", async () => {
    const real = new URL(POSTGRES_URL!);
    const relayPort = await closedPort();
    const relay = net.createServer((client) => {
      const upstream = net.connect(Number(real.port || 5432), real.hostname);
      client.on("error", () => upstream.destroy());
      upstream.on("error", () => client.destroy());
      client.pipe(upstream);
      upstream.pipe(client);
    });
    const schema = `wait_${Math.random().toString(36).slice(2, 10)}`;
    cleanups.push(async () => {
      await new Promise<void>((done) => relay.close(() => done()));
      const direct = new pg.Client({ connectionString: POSTGRES_URL });
      await direct.connect();
      try {
        await direct.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      } finally {
        await direct.end();
      }
    });
    const through = new URL(POSTGRES_URL!);
    through.hostname = "127.0.0.1";
    through.port = String(relayPort);

    const time = fakeTime();
    let started = false;
    const sleep = async (ms: number): Promise<void> => {
      await time.sleep(ms);
      // The third wait is the moment PostgreSQL "comes up".
      if (!started && time.waits.length === 3) {
        started = true;
        await new Promise<void>((done) => relay.listen(relayPort, "127.0.0.1", done));
      }
    };
    const config = configFor({
      DB_DRIVER: "postgres",
      DATABASE_URL: through.toString(),
      DB_SCHEMA: schema,
      DB_CONNECT_TIMEOUT_SECONDS: "60",
    });
    const app = await createServerApp(config, { clock: time.clock, sleep });
    apps.push(app);
    expect(started).toBe(true);
    expect(time.waits.length).toBeGreaterThanOrEqual(3);
    expect(app.repository).not.toBeNull();
    // ping() resolves when the database answers and rejects when it does not.
    await expect(app.repository!.ping()).resolves.not.toThrow();
  });
});
