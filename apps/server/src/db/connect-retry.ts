/**
 * Waits for a database that is not up yet. A server that starts beside a PostgreSQL that is still
 * starting (a fresh install on Kubernetes, a Compose stack brought up together, a node that
 * restarted) would otherwise exit at the first refused connection and be started again by the
 * platform, which looks like a fault. So it keeps trying for a while.
 *
 * Only errors that mean "nobody is answering yet" are tried again. A wrong password, a database
 * that does not exist or a migration that fails will not get better by waiting, so they stop at
 * once with their own message.
 */

/** Network errors (Node's system error codes) and PostgreSQL's "not now" states (SQLSTATE). */
const TRANSIENT_CODES: ReadonlySet<string> = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EPIPE",
  // 57P01 admin_shutdown, 57P02 crash_shutdown, 57P03 cannot_connect_now (still starting up).
  "57P01",
  "57P02",
  "57P03",
  // Class 08: connection exception. 53300: too many connections (another pod is still closing).
  "08000",
  "08001",
  "08003",
  "08004",
  "08006",
  "53300",
]);

/** Errors `pg` raises itself, without a code. */
const TRANSIENT_MESSAGES = [
  "connection terminated unexpectedly",
  "connection terminated due to connection timeout",
  "the database system is starting up",
  "the database system is shutting down",
];

/** Whether the database might answer if asked again in a moment. */
export function isTransientConnectionError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { code, message, errors } = error as {
    code?: unknown;
    message?: unknown;
    errors?: unknown;
  };
  if (typeof code === "string" && TRANSIENT_CODES.has(code)) return true;
  // Node tries an address of each family in turn and reports all failures in one error.
  if (Array.isArray(errors) && errors.length > 0) return errors.every(isTransientConnectionError);
  if (typeof message === "string") {
    const text = message.toLowerCase();
    return TRANSIENT_MESSAGES.some((known) => text.includes(known));
  }
  return false;
}

/** The last thing the database said, for a log line; never the address, which may hold a password. */
export function reasonOf(error: unknown): string {
  if (error instanceof Error) {
    const inner = (error as Error & { errors?: unknown }).errors;
    if (error.message === "" && Array.isArray(inner) && inner[0] instanceof Error) {
      return reasonOf(inner[0]);
    }
    const code = (error as Error & { code?: unknown }).code;
    const text = error.message === "" ? error.name : error.message;
    return typeof code === "string" && !text.includes(code) ? `${code}: ${text}` : text;
  }
  return String(error);
}

/** How long and how often to try again. */
export interface ConnectRetryOptions {
  /** How long to keep trying, in milliseconds. 0 tries once and gives up at the first error. */
  timeoutMs: number;
  /** The wait after the first failure; it doubles up to `maxDelayMs`. */
  firstDelayMs?: number;
  maxDelayMs?: number;
  clock?: () => number;
  sleep?: (ms: number) => Promise<void>;
  /** Told before each wait. */
  onRetry?: (event: {
    attempt: number;
    waitedMs: number;
    nextDelayMs: number;
    reason: string;
  }) => void;
}

/** The error of a wait that ran out: says how long it waited and what the last answer was. */
export class DatabaseUnavailableError extends Error {
  override readonly name = "DatabaseUnavailableError";
  constructor(
    readonly waitedMs: number,
    readonly attempts: number,
    cause: unknown,
  ) {
    super(
      `the database did not answer for ${Math.round(waitedMs / 1000)} s ` +
        `(${attempts} attempts; last: ${reasonOf(cause)})`,
      { cause },
    );
  }
}

/** Runs `open` until it succeeds, fails with an error waiting will not cure, or the time is up. */
export async function openWithRetry<T>(
  open: () => Promise<T>,
  options: ConnectRetryOptions,
): Promise<T> {
  const clock = options.clock ?? Date.now;
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  const firstDelayMs = options.firstDelayMs ?? 500;
  const maxDelayMs = options.maxDelayMs ?? 5_000;
  const started = clock();
  for (let attempt = 1; ; attempt++) {
    try {
      return await open();
    } catch (error) {
      const waitedMs = clock() - started;
      if (options.timeoutMs <= 0 || !isTransientConnectionError(error)) throw error;
      const remainingMs = options.timeoutMs - waitedMs;
      if (remainingMs <= 0) throw new DatabaseUnavailableError(waitedMs, attempt, error);

      // The last wait is cut short so the time is not overrun by a whole delay.
      const nextDelayMs = Math.min(firstDelayMs * 2 ** (attempt - 1), maxDelayMs, remainingMs);
      options.onRetry?.({ attempt, waitedMs, nextDelayMs, reason: reasonOf(error) });
      await sleep(nextDelayMs);
    }
  }
}
