/**
 * Asks the browser not to clear the page's data (saved boards, scores, replays and the offline
 * copy of the page) when the device runs low on space or the site has not been opened for a while.
 *
 * Browsers decide on their own: Chrome grants it from how the site is used, Firefox asks the
 * player, Safari grants it only to a page added to the Home Screen. A refusal is remembered so the
 * request is not repeated on every start.
 */

/** The parts of `navigator.storage` this module uses. */
export interface StorageManagerLike {
  persist?: () => Promise<boolean>;
  persisted?: () => Promise<boolean>;
}

/** What a request for persistent storage needs from the page. */
export interface PersistDeps {
  storage: StorageManagerLike | undefined;
  /** When a request was last made, in milliseconds since the epoch, or 0 when none was. */
  lastAttempt(): number;
  recordAttempt(at: number): void;
  now(): number;
}

/** How a request for persistent storage ended. */
export type PersistOutcome = "unsupported" | "already" | "recent" | "granted" | "denied" | "error";

/** How long a refusal is respected before asking again. */
export const PERSIST_RETRY_MS = 14 * 864e5;

/** Asks the browser not to evict the saved data, unless it already agreed or was asked recently. */
export async function requestPersistentStorage(deps: PersistDeps): Promise<PersistOutcome> {
  const manager = deps.storage;
  if (!manager || typeof manager.persist !== "function") return "unsupported";
  try {
    if (typeof manager.persisted === "function" && (await manager.persisted())) return "already";
    const at = deps.now();
    const last = deps.lastAttempt();
    if (last > 0 && last <= at && at - last < PERSIST_RETRY_MS) return "recent";
    // Recorded before asking: a browser that shows a prompt must not show it again on every start.
    deps.recordAttempt(at);
    return (await manager.persist()) ? "granted" : "denied";
  } catch {
    return "error";
  }
}
