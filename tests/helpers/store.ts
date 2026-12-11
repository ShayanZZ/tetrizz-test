/**
 * A real Redis-compatible store for the tests that need one: Valkey and Redis servers started from
 * the binaries on this machine, each on a free port, with nothing written to disk.
 *
 * Which binaries: `TEST_VALKEY_BIN` and `TEST_REDIS_BIN` (paths), else `valkey-server` and
 * `redis-server` found on the PATH. Without any, the tests that need a store are skipped, unless
 * `TEST_REQUIRE_STORE=1` is set (CI sets it): then `storeIsInstalled` fails, so a runner that lost
 * its store cannot go green by skipping.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { accessSync, constants, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { Redis } from "ioredis";

export interface StoreKind {
  name: "valkey" | "redis";
  binary: string;
}

function onPath(name: string): string | null {
  for (const dir of (process.env["PATH"] ?? "").split(delimiter)) {
    const candidate = join(dir, name);
    try {
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch {
      // Not in this directory.
    }
  }
  return null;
}

export function availableStores(): StoreKind[] {
  const found: StoreKind[] = [];
  const valkey = process.env["TEST_VALKEY_BIN"] || onPath("valkey-server");
  const redis = process.env["TEST_REDIS_BIN"] || onPath("redis-server");
  if (valkey) found.push({ name: "valkey", binary: valkey });
  if (redis) found.push({ name: "redis", binary: redis });
  return found;
}

export const stores = availableStores();
export const storeIsRequired = process.env["TEST_REQUIRE_STORE"] === "1";
export const storeIsInstalled = stores.length > 0;

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      const port = typeof address === "object" && address ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

async function answers(url: string, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const client = new Redis(url, {
      lazyConnect: true,
      maxRetriesPerRequest: 0,
      retryStrategy: () => null,
    });
    client.on("error", () => {});
    try {
      await client.connect();
      await client.ping();
      client.disconnect();
      return true;
    } catch {
      client.disconnect();
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  return false;
}

export interface Store {
  readonly kind: StoreKind;
  readonly url: string;
  /** Ends the server abruptly (SIGKILL), as a crashed machine would; everything it held is gone. */
  kill(): Promise<void>;
  /** Starts it again on the same port, empty. */
  start(): Promise<void>;
  /** Ends the server and removes what it made. */
  stop(): Promise<void>;
}

export async function startStore(
  kind: StoreKind,
  options: { password?: string } = {},
): Promise<Store> {
  const port = await freePort();
  const dir = mkdtempSync(join(tmpdir(), `tetrizz-${kind.name}-`));
  const url = options.password
    ? `redis://:${encodeURIComponent(options.password)}@127.0.0.1:${port}`
    : `redis://127.0.0.1:${port}`;
  let child: ChildProcess | null = null;

  async function start(): Promise<void> {
    child = spawn(
      kind.binary,
      [
        "--port",
        String(port),
        "--bind",
        "127.0.0.1",
        "--save",
        "",
        "--appendonly",
        "no",
        "--dir",
        dir,
        ...(options.password ? ["--requirepass", options.password] : []),
      ],
      { stdio: "ignore" },
    );
    child.on("error", () => {});
    if (!(await answers(url, 8000))) throw new Error(`${kind.name} did not start on port ${port}`);
  }
  async function kill(): Promise<void> {
    const running = child;
    child = null;
    if (!running || running.exitCode !== null) return;
    await new Promise<void>((resolve) => {
      running.once("exit", () => resolve());
      running.kill("SIGKILL");
    });
  }
  await start();
  return {
    kind,
    url,
    kill,
    start,
    async stop() {
      await kill();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

/** A key prefix no other test of the run uses, so tests can share one store without meeting. */
let prefixes = 0;
export const freshPrefix = (): string => `t${process.pid}x${Date.now().toString(36)}x${++prefixes}`;

/** Waits until `check` is true, looking every few milliseconds. */
export async function until(check: () => boolean | Promise<boolean>, ms = 5000): Promise<void> {
  const end = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > end) throw new Error("timed out waiting");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}
