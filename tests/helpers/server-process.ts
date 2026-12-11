/**
 * The built room server as real child processes, for the tests that need what only a real process
 * shows: the entry point and its settings, signals, exit codes, and a death without a word
 * (SIGKILL), which closes sockets as the kernel does and runs no clean-up at all.
 */
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const root = fileURLToPath(new URL("../..", import.meta.url));

/**
 * Builds `apps/server` as `npm run build` does, into `outDir`, and returns the file to run.
 * `outDir` must lie inside the repository, so that the packages the bundle leaves out are found.
 */
export async function buildServer(outDir: string): Promise<string> {
  mkdirSync(outDir, { recursive: true });
  const vite = join(root, "node_modules/vite/bin/vite.js");
  await promisify(execFile)(
    process.execPath,
    [vite, "build", "--outDir", outDir, "--emptyOutDir", "--logLevel", "error"],
    { cwd: join(root, "apps/server"), env: { PATH: process.env["PATH"] ?? "" } },
  );
  writeFileSync(join(outDir, "package.json"), '{ "type": "module" }\n');
  return join(outDir, "index.js");
}

export interface Exit {
  code: number | null;
  signal: NodeJS.Signals | null;
}

export interface ServerProcess {
  readonly port: number;
  /** Everything the process printed so far. */
  output(): string;
  /** Resolves when the process has ended, however it ended. */
  readonly exited: Promise<Exit>;
  alive(): boolean;
  /** `docker stop`: SIGTERM, then wait for the process to end by itself. */
  terminate(ms?: number): Promise<Exit>;
  /** A crash: SIGKILL. */
  kill(): Promise<Exit>;
  readyStatus(): Promise<number>;
  /** The sum of every sample of one metric (all its label sets); NaN when it is not there. */
  metric(name: string): Promise<number>;
}

/** Starts one server with exactly the settings given and waits until it listens. */
export async function startServer(
  bundle: string,
  env: Record<string, string>,
): Promise<ServerProcess> {
  const child: ChildProcess = spawn(process.execPath, [bundle], {
    env: { PATH: process.env["PATH"] ?? "", HOST: "127.0.0.1", PORT: "0", ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  let running = true;
  const exited = new Promise<Exit>((resolve) => {
    child.once("exit", (code, signal) => {
      running = false;
      resolve({ code, signal });
    });
  });
  const port = await new Promise<number>((resolve, reject) => {
    const fail = (why: string) => {
      child.kill("SIGKILL");
      reject(new Error(`the server ${why}:\n${output}`));
    };
    const timer = setTimeout(() => fail("did not start in time"), 20_000);
    const read = (chunk: Buffer) => {
      output += chunk.toString("utf8");
      const line = /^.*"msg":"TetriZZ server listening".*$/m.exec(output)?.[0];
      if (!line) return;
      clearTimeout(timer);
      resolve((JSON.parse(line) as { port: number }).port);
    };
    child.stdout?.on("data", read);
    child.stderr?.on("data", read);
    void exited.then(() => {
      clearTimeout(timer);
      fail("ended while starting");
    });
  });

  const end = async (signal: NodeJS.Signals, ms: number): Promise<Exit> => {
    if (running) child.kill(signal);
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        child.kill("SIGKILL");
        reject(new Error(`the server did not end within ${ms} ms of ${signal}:\n${output}`));
      }, ms);
    });
    try {
      return await Promise.race([exited, late]);
    } finally {
      clearTimeout(timer);
    }
  };

  const get = (path: string) => fetch(`http://127.0.0.1:${port}${path}`);
  return {
    port,
    output: () => output,
    exited,
    alive: () => running,
    terminate: (ms = 10_000) => end("SIGTERM", ms),
    kill: () => end("SIGKILL", 5000),
    async readyStatus() {
      const response = await get("/readyz");
      await response.arrayBuffer();
      return response.status;
    },
    async metric(name) {
      const text = await (await get("/metrics")).text();
      const sample = new RegExp(`^${name}(?:\\{[^}]*\\})? (\\S+)$`, "gm");
      const values = [...text.matchAll(sample)].map((match) => Number(match[1]));
      return values.length ? values.reduce((sum, value) => sum + value, 0) : Number.NaN;
    },
  };
}
