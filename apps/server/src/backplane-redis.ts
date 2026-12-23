/**
 * The room directory and the frame bus of `@tetrizz/protocol`, kept in a Redis-compatible store
 * (Valkey or Redis) so that several server processes can serve the same rooms.
 *
 * Directory: one key per room, `{prefix}:room:<code>`, holding `<owner>|<listing as JSON>` with an
 * expiry that the owner renews, and one sorted set, `{prefix}:public`, of the codes of public rooms
 * with someone connected (score: created time). Every change is one Lua script, so a claim, an
 * update and a release are atomic and only the owner can change or remove a room. All keys carry
 * the hash tag `{prefix}`, so the same scripts work on a clustered store too (the client here is a
 * plain one, so a cluster is reached through one endpoint; see docs/SERVER.md).
 *
 * Bus: one channel per process and one for broadcasts, over a second connection that only
 * subscribes. Delivery is in order from one process to another and at most once: a command that is
 * cut off is not sent again after a reconnect, and a message sent while the store is unreachable is
 * dropped. Whenever messages may have been lost (a connection closed, a publish failed, the
 * subscription stopped answering) the reset handlers run once for that gap, and the room model ends
 * every connection that depended on the bus.
 *
 * Failover: a process writes a heartbeat key (`{prefix}:pod:<id>`, short expiry, renewed every few
 * seconds) and puts its id in the set `{prefix}:pods`. Each room also has an index entry
 * (`{prefix}:pod-rooms:<owner>`) and a snapshot (`{prefix}:snap:<code>`, the expiry of the room's
 * key, renewed with it). A process is dead when its heartbeat is gone and never because a message
 * to it failed. Another process finds the rooms of a dead one (`orphans`) and takes one over with
 * a single script (`adoptRoom`) that checks the heartbeat, the owner and the snapshot and moves the
 * room, so of two processes adopting one room exactly one succeeds.
 *
 * Leases: `{prefix}:lease:<name>` holds the id of the process that has the lease, with an expiry.
 * One script takes a free lease or extends the caller's own; another frees it only for its holder.
 * A lease that nobody renews (a claim, such as the digest of a day) just runs out.
 *
 * Health: every few seconds the process pings the store and sends itself a message through the
 * subscription. Only when both come back is the backplane "up" (`isUp`, for `/readyz`).
 *
 * Nothing here is secret except the address (it may hold a password): errors are reported with the
 * password cut out and the address itself is never logged.
 */
import {
  isListed,
  type Backplane,
  type BusMessage,
  type FrameBus,
  type Failover,
  type LeaseStore,
  type Orphan,
  type PublicListing,
  type RoomListing,
  type RoomSnapshot,
  publicListingOf,
} from "@tetrizz/protocol";
import { Redis } from "ioredis";

/** How long a room stays in the directory without a renewal, in milliseconds. */
export const DIRECTORY_TTL_MS = 60_000;
/** How often the owner renews the rooms it holds. */
export const DIRECTORY_RENEW_MS = 20_000;
/** How long a process's heartbeat lives without a renewal, in milliseconds. */
export const POD_TTL_MS = 10_000;
/** How often a process renews its heartbeat. */
export const POD_BEAT_MS = 3_000;
/** The longest a hand-over waits for the store at each of its two steps. */
export const HAND_OVER_WAIT_MS = 3_000;
const HEALTH_MS = 5_000;
const ECHO_MS = 2_000;
const LIST_CACHE_MS = 1_000;
/** The most room codes one public-list read looks at. */
const LIST_SCAN = 5_000;

/** How to reach the store and how long its entries live. */
export interface RedisBackplaneOptions {
  /** `redis://` or `rediss://` (TLS); may hold a password. */
  url: string;
  /** Names this process; letters, digits, `.`, `_`, `-`; unique among the processes sharing a store. */
  podId: string;
  /** Put in front of every key and channel (and used as the hash tag). Default `tetrizz`. */
  keyPrefix?: string;
  ttlMs?: number;
  renewMs?: number;
  /** How long this process's heartbeat lives without a renewal. */
  podTtlMs?: number;
  /** How often this process renews its heartbeat. */
  beatMs?: number;
  healthMs?: number;
  echoMs?: number;
  listCacheMs?: number;
  /** Every problem with the store, as text with the password cut out. */
  onProblem?: (what: string, message: string) => void;
}

/**
 * The `Backplane` kept in a Redis-compatible store, with what only several processes need: the bus,
 * failover and leases.
 */
export interface RedisBackplane extends Backplane {
  readonly bus: FrameBus;
  readonly failover: Failover;
  readonly leases: LeaseStore;
  /** Resolves when the store has answered and the subscription works; rejects after `timeoutMs`. */
  ready(timeoutMs?: number): Promise<void>;
  /** Whether the store is reachable and the bus works right now. */
  isUp(): boolean;
  /** Called with `true` when the backplane comes up and `false` when it goes down. */
  onStatus(handler: (up: boolean) => void): void;
  /** How many rooms this process keeps in the directory. */
  held(): number;
  /** Renews every room this process holds, putting back one the store lost. Runs by itself too. */
  renew(): Promise<void>;
  /**
   * Renews this process's heartbeat now (it runs by itself too). When the heartbeat had lapsed and
   * rooms are held, they are renewed at once, which tells this process whether another one took
   * them over meanwhile.
   */
  heartbeat(): Promise<void>;
  /**
   * What a killed process does, for tests and drills: every timer stops and both connections are
   * cut, and nothing is released or deleted, so the heartbeat runs out and the rooms stay in the
   * directory for another process to adopt.
   */
  crash(): void;
  /** Takes this process's rooms out of the directory and stops renewing them (a stopping pod). */
  drain(): Promise<void>;
  /**
   * A stopping process leaves its rooms for the others instead of ending them: one last renewal
   * gives every room and snapshot a full lifetime, then the heartbeat is taken away and renewing
   * stops. The rooms stay in the directory under this process's id, which is now a stopped
   * process, so the others adopt them (a sweep or a join, as after a crash, but at once and
   * with the snapshots current). Resolves to the number of rooms left. Afterwards `close` keeps
   * the process in the registry, so the sweep of another process still finds its rooms.
   */
  handOver(): Promise<number>;
  /** `drain` (or `handOver`, if that was called), then closes both connections. */
  close(): Promise<void>;
  /**
   * Resolves once every command this process has sent is answered and every message that other
   * processes published before that has arrived here. Used by tests (to know when a cluster is
   * quiet) and by a graceful stop.
   */
  idle(): Promise<void>;
  /** Grows with every command sent and every bus message received; unchanged means nothing happened. */
  activity(): number;
}

/**
 * KEYS: the room, the public set, the owner's index. ARGV: the stored value, the expiry, whether
 * the room is listed, its created time, its code.
 */
const CLAIM = `
if redis.call('SET', KEYS[1], ARGV[1], 'NX', 'PX', ARGV[2]) then
  if ARGV[3] == '1' then redis.call('ZADD', KEYS[2], ARGV[4], ARGV[5]) end
  redis.call('SADD', KEYS[3], ARGV[5])
  return 1
end
return 0`;

/**
 * KEYS: the room, the public set, the owner's index, the snapshot. ARGV: the stored value, the
 * expiry, whether the room is listed, its created time, its code, the owner, whether a missing room
 * is put back (renewal), the snapshot to write ('' to leave it).
 * 1 updated, 2 put back (renewal only), 0 no such room, -1 another process owns the code.
 */
const UPDATE = `
local current = redis.call('GET', KEYS[1])
if not current then
  if ARGV[7] ~= '1' then return 0 end
  redis.call('SET', KEYS[1], ARGV[1], 'PX', ARGV[2])
  if ARGV[3] == '1' then redis.call('ZADD', KEYS[2], ARGV[4], ARGV[5]) else redis.call('ZREM', KEYS[2], ARGV[5]) end
  redis.call('SADD', KEYS[3], ARGV[5])
  if ARGV[8] ~= '' then redis.call('SET', KEYS[4], ARGV[8], 'PX', ARGV[2]) end
  return 2
end
local bar = string.find(current, '|', 1, true)
if not bar or string.sub(current, 1, bar - 1) ~= ARGV[6] then return -1 end
redis.call('SET', KEYS[1], ARGV[1], 'PX', ARGV[2])
if ARGV[3] == '1' then redis.call('ZADD', KEYS[2], ARGV[4], ARGV[5]) else redis.call('ZREM', KEYS[2], ARGV[5]) end
redis.call('SADD', KEYS[3], ARGV[5])
if ARGV[8] ~= '' then redis.call('SET', KEYS[4], ARGV[8], 'PX', ARGV[2]) else redis.call('PEXPIRE', KEYS[4], ARGV[2]) end
return 1`;

/** KEYS: the room, the public set, the owner's index, the snapshot. ARGV: the owner, the code. */
const RELEASE = `
local current = redis.call('GET', KEYS[1])
if not current then
  redis.call('ZREM', KEYS[2], ARGV[2])
  redis.call('SREM', KEYS[3], ARGV[2])
  redis.call('DEL', KEYS[4])
  return 0
end
local bar = string.find(current, '|', 1, true)
if bar and string.sub(current, 1, bar - 1) == ARGV[1] then
  redis.call('DEL', KEYS[1])
  redis.call('ZREM', KEYS[2], ARGV[2])
  redis.call('SREM', KEYS[3], ARGV[2])
  redis.call('DEL', KEYS[4])
  return 1
end
return 0`;

/**
 * KEYS: the room, the snapshot. ARGV: the owner, the snapshot, the expiry.
 * 1 stored, 0 no such room, -1 another process owns the room.
 */
const SAVE_SNAPSHOT = `
local current = redis.call('GET', KEYS[1])
if not current then return 0 end
local bar = string.find(current, '|', 1, true)
if not bar or string.sub(current, 1, bar - 1) ~= ARGV[1] then return -1 end
redis.call('SET', KEYS[2], ARGV[2], 'PX', ARGV[3])
return 1`;

/**
 * Takes a room over from a stopped process. KEYS: the room, its snapshot, the public set, the old
 * owner's index, the new owner's index, the old owner's heartbeat. ARGV: the old owner, the new
 * owner, the code, the expiry. Returns {snapshot, new stored value}, or false and changes nothing
 * when the old owner is alive or no longer owns the room. A stopped owner's room that has no
 * snapshot is removed: nobody can run it.
 */
const ADOPT = `
if redis.call('EXISTS', KEYS[6]) == 1 then return false end
local current = redis.call('GET', KEYS[1])
if not current then
  redis.call('SREM', KEYS[4], ARGV[3])
  redis.call('DEL', KEYS[2])
  redis.call('ZREM', KEYS[3], ARGV[3])
  return false
end
local bar = string.find(current, '|', 1, true)
if not bar or string.sub(current, 1, bar - 1) ~= ARGV[1] then return false end
local snapshot = redis.call('GET', KEYS[2])
if not snapshot then
  redis.call('DEL', KEYS[1])
  redis.call('ZREM', KEYS[3], ARGV[3])
  redis.call('SREM', KEYS[4], ARGV[3])
  return false
end
local value = ARGV[2] .. string.sub(current, bar)
redis.call('SET', KEYS[1], value, 'PX', ARGV[4])
redis.call('PEXPIRE', KEYS[2], ARGV[4])
redis.call('ZREM', KEYS[3], ARGV[3])
redis.call('SREM', KEYS[4], ARGV[3])
redis.call('SADD', KEYS[5], ARGV[3])
return {snapshot, value}`;

/**
 * Forgets a stopped process that has no rooms left. KEYS: the registry, the process's heartbeat,
 * its index. ARGV: its id. One script, so a process that came back in between is not forgotten.
 */
const FORGET_POD = `
if redis.call('EXISTS', KEYS[2]) == 0 and redis.call('SCARD', KEYS[3]) == 0 then
  return redis.call('SREM', KEYS[1], ARGV[1])
end
return 0`;

/**
 * Takes a lease or extends the caller's own. KEYS: the lease. ARGV: the holder, the lifetime in
 * milliseconds. 1 when the holder has it afterwards, 0 when another holder does.
 */
const LEASE = `
local current = redis.call('GET', KEYS[1])
if not current then
  redis.call('SET', KEYS[1], ARGV[1], 'PX', ARGV[2])
  return 1
end
if current == ARGV[1] then
  redis.call('PEXPIRE', KEYS[1], ARGV[2])
  return 1
end
return 0`;

/** Frees a lease, only for its holder. KEYS: the lease. ARGV: the holder. 1 when it was freed. */
const LEASE_RELEASE = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0`;

/** KEYS[1] is the public set, KEYS[2..] are room keys whose codes are ARGV[1..]; drops the missing ones. */
const DROP_MISSING = `
local dropped = 0
for i = 2, #KEYS do
  if redis.call('EXISTS', KEYS[i]) == 0 then
    dropped = dropped + redis.call('ZREM', KEYS[1], ARGV[i - 1])
  end
end
return dropped`;

interface Scripts {
  tzClaim(...args: Array<string | number>): Promise<number>;
  tzUpdate(...args: Array<string | number>): Promise<number>;
  tzRelease(...args: Array<string | number>): Promise<number>;
  tzDropMissing(...args: Array<string | number>): Promise<number>;
  tzSaveSnapshot(...args: Array<string | number>): Promise<number>;
  tzAdopt(...args: Array<string | number>): Promise<[string, string] | null>;
  tzForgetPod(...args: Array<string | number>): Promise<number>;
  tzLease(...args: Array<string | number>): Promise<number>;
  tzLeaseRelease(...args: Array<string | number>): Promise<number>;
}

const REQUIRED_TEXT: Record<BusMessage["k"], readonly string[]> = {
  open: ["link", "id", "name", "frame"],
  frame: ["link", "text"],
  close: ["link"],
  back: ["link", "text"],
  seated: ["link"],
  left: ["link"],
  drop: ["link"],
  evict: ["id"],
  release: ["id", "except"],
};

/** A message from the store is only passed on when it has the shape its kind needs. */
export function parseBusMessage(value: unknown): BusMessage | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const kind = record["k"];
  if (typeof kind !== "string" || !Object.hasOwn(REQUIRED_TEXT, kind)) return null;
  for (const field of REQUIRED_TEXT[kind as BusMessage["k"]] ?? [])
    if (typeof record[field] !== "string") return null;
  return record as unknown as BusMessage;
}

/** What the directory holds for a room, or null for text that is not a listing. */
export function parseListing(raw: string | null): RoomListing | null {
  if (!raw) return null;
  const bar = raw.indexOf("|");
  if (bar < 1) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw.slice(bar + 1));
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  const ok =
    typeof v["code"] === "string" &&
    (v["visibility"] === "public" || v["visibility"] === "private") &&
    typeof v["createdAt"] === "number" &&
    typeof v["locked"] === "boolean" &&
    typeof v["host"] === "string" &&
    typeof v["players"] === "number" &&
    typeof v["spectators"] === "number" &&
    typeof v["mode"] === "string" &&
    typeof v["present"] === "boolean";
  if (!ok) return null;
  return {
    code: v["code"] as string,
    owner: raw.slice(0, bar),
    visibility: v["visibility"] as RoomListing["visibility"],
    createdAt: v["createdAt"] as number,
    locked: v["locked"] as boolean,
    host: v["host"] as string,
    players: v["players"] as number,
    spectators: v["spectators"] as number,
    mode: v["mode"] as string,
    present: v["present"] as boolean,
  };
}

/** The owner a stored directory value was written under, or null for text that has none. */
export function ownerOfStored(raw: string | null): string | null {
  if (!raw) return null;
  const bar = raw.indexOf("|");
  return bar < 1 ? null : raw.slice(0, bar);
}

/** A snapshot read back from the store, or null for text that is not one. */
export function parseSnapshot(raw: string | null): RoomSnapshot | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  const settings = v["settings"];
  const seats = v["seats"];
  const ok =
    typeof v["code"] === "string" &&
    typeof v["hostId"] === "string" &&
    typeof v["seed"] === "number" &&
    typeof settings === "object" &&
    settings !== null &&
    !Array.isArray(settings) &&
    typeof v["password"] === "string" &&
    (v["visibility"] === "public" || v["visibility"] === "private") &&
    typeof v["createdAt"] === "number" &&
    Array.isArray(seats) &&
    seats.every((seat: unknown) => {
      if (typeof seat !== "object" || seat === null) return false;
      const r = seat as Record<string, unknown>;
      const state = r["state"] as Record<string, unknown> | null;
      return (
        typeof r["id"] === "string" &&
        typeof r["username"] === "string" &&
        typeof state === "object" &&
        state !== null &&
        (state["role"] === "player" || state["role"] === "spec") &&
        typeof state["joined"] === "number"
      );
    });
  return ok ? (value as RoomSnapshot) : null;
}

/** The text of an error with the password of the store's address cut out. */
export function redactStoreError(error: unknown, url: string): string {
  let text = error instanceof Error ? error.message : String(error);
  try {
    const password = decodeURIComponent(new URL(url).password);
    if (password) text = text.split(password).join("***");
  } catch {
    // An address that does not parse has no password to cut out.
  }
  return text;
}

/** Creates the backplane of one process. */
export function createRedisBackplane(options: RedisBackplaneOptions): RedisBackplane {
  const { url, podId } = options;
  const prefix = options.keyPrefix ?? "tetrizz";
  const ttlMs = options.ttlMs ?? DIRECTORY_TTL_MS;
  const renewMs = options.renewMs ?? DIRECTORY_RENEW_MS;
  const podTtlMs = options.podTtlMs ?? POD_TTL_MS;
  const beatMs = options.beatMs ?? POD_BEAT_MS;
  const healthMs = options.healthMs ?? HEALTH_MS;
  const echoMs = options.echoMs ?? ECHO_MS;
  const listCacheMs = options.listCacheMs ?? LIST_CACHE_MS;
  const tag = `{${prefix}}`;
  const roomKey = (code: string): string => `${tag}:room:${code}`;
  const publicKey = `${tag}:public`;
  const podsKey = `${tag}:pods`;
  const podKey = (id: string): string => `${tag}:pod:${id}`;
  const podRoomsKey = (id: string): string => `${tag}:pod-rooms:${id}`;
  const snapKey = (code: string): string => `${tag}:snap:${code}`;
  const leaseKey = (name: string): string => `${tag}:lease:${name}`;
  const ownChannel = `${tag}:bus:${podId}`;
  const allChannel = `${tag}:bus:all`;

  const problem = (what: string, error: unknown): void =>
    options.onProblem?.(what, redactStoreError(error, url));

  const common = {
    connectionName: `tetrizz:${podId}`,
    connectTimeout: 5_000,
    keepAlive: 10_000,
    // RESP2 works with every Redis and Valkey version and every managed service.
    protocol: 2 as const,
    retryStrategy: (times: number): number => Math.min(times * 250, 3_000),
  };
  // Commands never wait for a connection and never run twice: a cut-off command fails, and the
  // caller (the room model) answers `busy` or goes on without it.
  const cmd = new Redis(url, {
    ...common,
    enableOfflineQueue: false,
    autoResendUnfulfilledCommands: false,
    commandTimeout: 5_000,
    maxRetriesPerRequest: 0,
  });
  const sub = new Redis(url, { ...common, maxRetriesPerRequest: null });
  cmd.defineCommand("tzClaim", { numberOfKeys: 3, lua: CLAIM });
  cmd.defineCommand("tzUpdate", { numberOfKeys: 4, lua: UPDATE });
  cmd.defineCommand("tzRelease", { numberOfKeys: 4, lua: RELEASE });
  cmd.defineCommand("tzSaveSnapshot", { numberOfKeys: 2, lua: SAVE_SNAPSHOT });
  cmd.defineCommand("tzAdopt", { numberOfKeys: 6, lua: ADOPT });
  cmd.defineCommand("tzForgetPod", { numberOfKeys: 3, lua: FORGET_POD });
  cmd.defineCommand("tzLease", { numberOfKeys: 1, lua: LEASE });
  cmd.defineCommand("tzLeaseRelease", { numberOfKeys: 1, lua: LEASE_RELEASE });
  // This one takes as many keys as there are rooms, so the first argument says how many.
  cmd.defineCommand("tzDropMissing", { lua: DROP_MISSING });
  const scripts = cmd as unknown as Scripts;

  // Errors of a connection are events in ioredis; one line per gap is enough.
  let reportedGap = false;
  const onConnectionError = (which: string) => (error: unknown) => {
    if (reportedGap) return;
    reportedGap = true;
    problem(`${which} connection`, error);
  };
  cmd.on("error", onConnectionError("command"));
  sub.on("error", onConnectionError("subscriber"));

  const held = new Map<string, RoomListing>();
  /** The latest snapshot of each held room (as text), so a renewal can put a lost one back. */
  const heldSnapshots = new Map<string, string>();
  /** Codes this process is claiming right now, so the startup look does not mistake them for leftovers. */
  const claiming = new Set<string>();
  const lostHandlers: Array<(code: string) => void> = [];
  let up = false;
  let closing = false;
  let draining = false;
  /** `handOver` was called: the heartbeat must not come back, and the registry entry stays. */
  let handedOver = false;
  let crashed = false;
  /** Whether the rooms an earlier process left under this id have been looked at. */
  let startupDone = false;
  const statusHandlers: Array<(up: boolean) => void> = [];
  const resetHandlers: Array<() => void> = [];
  const messageHandlers: Array<(from: string, message: BusMessage) => void> = [];
  const waiters: Array<{
    resolve: () => void;
    reject: (error: Error) => void;
    timer: NodeJS.Timeout;
  }> = [];
  const echoes = new Map<number, () => void>();
  let echoSeq = 0;
  let pending = 0;
  let activity = 0;
  /** Counts a command while it is on its way, so `idle` knows when none is. */
  function track<T>(command: Promise<T>): Promise<T> {
    pending++;
    activity++;
    return command.finally(() => {
      pending--;
    });
  }

  const markUp = (): void => {
    if (up || closing) return;
    up = true;
    reportedGap = false;
    // Before anything else goes out on the command connection: whoever sees a room of this
    // process afterwards finds its heartbeat too.
    void heartbeat();
    for (const waiter of waiters.splice(0)) {
      clearTimeout(waiter.timer);
      waiter.resolve();
    }
    for (const handler of statusHandlers) handler(true);
    // The store may have lost the directory while it was away: put this process's rooms back.
    void renew();
  };

  const markDown = (why: string): void => {
    if (!up) return;
    up = false;
    problem("down", why);
    // Not inside the call that noticed (a send, an event): the room model may call back into us.
    queueMicrotask(() => {
      for (const handler of resetHandlers) handler();
      for (const handler of statusHandlers) handler(false);
    });
    kickSoon();
  };

  // --- heartbeat --------------------------------------------------------------------------------
  /**
   * This process says it is alive. A heartbeat that had lapsed while rooms are held means another
   * process may have adopted them: renew now, which finds out.
   */
  async function heartbeat(): Promise<void> {
    if (closing || crashed || handedOver || cmd.status !== "ready") return;
    try {
      const results =
        (await track(
          cmd
            .pipeline()
            .exists(podKey(podId))
            .set(podKey(podId), String(Date.now()), "PX", podTtlMs)
            .sadd(podsKey, podId)
            .exec(),
        )) ?? [];
      const failed = results.find(([error]) => error);
      if (failed?.[0]) return problem("heartbeat", failed[0]);
      const lapsed = results[0]?.[1] === 0;
      if (!startupDone) {
        startupDone = true;
        await removeLeftovers();
      } else if (lapsed && held.size) await renew();
    } catch (error) {
      problem("heartbeat", error);
    }
  }

  /**
   * Rooms the store holds under this process's id although this process holds none of them belong
   * to an earlier process with the same id (an id that was set by hand and not changed at a
   * restart). Nobody can run them and nobody would adopt them, since the id looks alive, so they
   * are removed instead of blocking their codes until they expire.
   */
  async function removeLeftovers(): Promise<void> {
    try {
      const codes = await track(cmd.smembers(podRoomsKey(podId)));
      const stale = codes.filter((code) => !held.has(code) && !claiming.has(code));
      if (!stale.length) return;
      const pipeline = cmd.pipeline();
      for (const code of stale)
        (pipeline as unknown as Scripts).tzRelease(
          roomKey(code),
          publicKey,
          podRoomsKey(podId),
          snapKey(code),
          podId,
          code,
        );
      await track(pipeline.exec());
      generation++;
      problem(
        "previous life",
        `${stale.length} room(s) left under this process id by an earlier process were removed (a process id must be new at every start)`,
      );
    } catch (error) {
      problem("startup", error);
    }
  }

  /** Another process owns a room this one thought it held: tell the room model, once. */
  function lose(code: string): void {
    if (!held.delete(code)) return;
    heldSnapshots.delete(code);
    for (const handler of lostHandlers) {
      try {
        handler(code);
      } catch (error) {
        problem("lost handler", error);
      }
    }
  }

  const beatTimer = setInterval(() => void heartbeat(), beatMs);
  beatTimer.unref();

  // --- health -----------------------------------------------------------------------------------
  let checking = false;
  let again = false;
  let soon: NodeJS.Timeout | null = null;

  async function check(): Promise<void> {
    if (closing) return;
    if (checking) {
      again = true;
      return;
    }
    checking = true;
    try {
      if (cmd.status !== "ready" || sub.status !== "ready") return markDown("not connected");
      await cmd.ping();
      if (await roundTrip()) markUp();
      else markDown("the subscription did not answer");
    } catch (error) {
      markDown(redactStoreError(error, url));
    } finally {
      checking = false;
      if (again) {
        again = false;
        kickSoon();
      }
    }
  }

  /** Sends this process a message through the store and waits for it: the subscription works. */
  async function roundTrip(): Promise<boolean> {
    const token = ++echoSeq;
    const heard = new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        echoes.delete(token);
        resolve(false);
      }, echoMs);
      echoes.set(token, () => {
        clearTimeout(timer);
        echoes.delete(token);
        resolve(true);
      });
    });
    await cmd.publish(ownChannel, JSON.stringify({ f: podId, e: token }));
    return heard;
  }

  function kickSoon(): void {
    if (closing || soon) return;
    soon = setTimeout(() => {
      soon = null;
      void check();
    }, 250);
    soon.unref();
  }

  cmd.on("ready", kickSoon);
  sub.on("ready", kickSoon);
  cmd.on("close", () => markDown("the command connection closed"));
  sub.on("close", () => markDown("the subscriber connection closed"));
  const healthTimer = setInterval(() => void check(), healthMs);
  healthTimer.unref();

  // --- bus --------------------------------------------------------------------------------------
  sub.on("message", (channel: string, text: string) => {
    let envelope: { f?: unknown; e?: unknown; m?: unknown };
    try {
      envelope = JSON.parse(text) as typeof envelope;
    } catch {
      return;
    }
    if (typeof envelope.f !== "string") return;
    if (typeof envelope.e === "number") {
      if (envelope.f === podId) echoes.get(envelope.e)?.();
      return;
    }
    // A broadcast also reaches the process that sent it; it is for the others.
    if (channel === allChannel && envelope.f === podId) return;
    const message = parseBusMessage(envelope.m);
    if (!message) return;
    activity++;
    for (const handler of messageHandlers) {
      try {
        handler(envelope.f, message);
      } catch (error) {
        problem("bus handler", error);
      }
    }
  });
  sub.subscribe(ownChannel, allChannel).catch((error: unknown) => problem("subscribe", error));

  const publish = (channel: string, message: BusMessage): void => {
    // While the store is out of reach the message is dropped; the reset has told the room model.
    if (!up) return;
    track(cmd.publish(channel, JSON.stringify({ f: podId, m: message }))).catch(
      (error: unknown) => {
        problem("publish", error);
        markDown("a message could not be sent");
      },
    );
  };
  const bus: FrameBus = {
    send: (to, message) => publish(`${tag}:bus:${to}`, message),
    broadcast: (message) => publish(allChannel, message),
    onMessage: (handler) => void messageHandlers.push(handler),
    onReset: (handler) => void resetHandlers.push(handler),
  };

  // --- directory --------------------------------------------------------------------------------
  const encode = (listing: RoomListing): string => `${listing.owner}|${JSON.stringify(listing)}`;
  const flag = (listing: RoomListing): string => (isListed(listing) ? "1" : "0");

  // The public list is read often (every page that opens the room list); one second old is fresh
  // enough for another process's changes, and this process's own changes drop the cache at once.
  let generation = 0;
  let cached: { generation: number; at: number; limit: number; value: PublicListing } | null = null;
  let inflight: { generation: number; limit: number; promise: Promise<PublicListing> } | null =
    null;

  async function readPublic(limit: number): Promise<PublicListing> {
    const codes = await track(cmd.zrevrange(publicKey, 0, LIST_SCAN - 1));
    if (!codes.length) return { rooms: [], total: 0 };
    const raws = await track(cmd.mget(codes.map(roomKey)));
    const live: RoomListing[] = [];
    const gone: string[] = [];
    codes.forEach((code, i) => {
      const raw = raws[i] ?? null;
      if (raw === null) return void gone.push(code);
      const listing = parseListing(raw);
      if (listing) live.push(listing);
    });
    // Rooms of a process that died: their keys expired, their names stay in the set until now.
    if (gone.length)
      track(scripts.tzDropMissing(1 + gone.length, publicKey, ...gone.map(roomKey), ...gone)).catch(
        (error: unknown) => problem("list cleanup", error),
      );
    const { rooms, total } = publicListingOf(live, limit);
    return { rooms, total };
  }

  const failover: Failover = {
    async saveSnapshot(code, owner, snapshot) {
      const text = JSON.stringify(snapshot);
      if (owner === podId && held.has(code)) heldSnapshots.set(code, text);
      const result = await track(
        scripts.tzSaveSnapshot(roomKey(code), snapKey(code), owner, text, ttlMs),
      );
      if (result === -1 && owner === podId) lose(code);
    },

    async deadPods(podIds) {
      if (!podIds.length) return [];
      const pipeline = cmd.pipeline();
      for (const id of podIds) pipeline.exists(podKey(id));
      const results = (await track(pipeline.exec())) ?? [];
      // An answer that is an error says nothing about the process: it must not look stopped.
      const failed = results.find(([error]) => error);
      if (failed?.[0]) throw failed[0];
      return podIds.filter((_, i) => results[i]?.[1] !== 1);
    },

    async orphans(limit) {
      if (limit <= 0) return [];
      const registered = (await track(cmd.smembers(podsKey))).filter((id) => id !== podId);
      if (!registered.length) return [];
      const pipeline = cmd.pipeline();
      for (const id of registered) pipeline.exists(podKey(id));
      const alive = (await track(pipeline.exec())) ?? [];
      const failed = alive.find(([error]) => error);
      if (failed?.[0]) throw failed[0];
      const stopped = registered.filter((_, i) => alive[i]?.[1] !== 1);
      const found: Orphan[] = [];
      for (const id of stopped) {
        if (found.length >= limit) break;
        const before = found.length;
        // A random pick, so that processes looking at the same moment tend to take different rooms.
        const codes = await track(cmd.srandmember(podRoomsKey(id), limit - found.length));
        if (codes.length) {
          const raws = await track(cmd.mget(codes.map(roomKey)));
          const stale: string[] = [];
          codes.forEach((code, i) => {
            if (ownerOfStored(raws[i] ?? null) === id) found.push({ code, owner: id });
            else stale.push(code);
          });
          // Entries of rooms that expired, or that another process adopted already.
          if (stale.length) await track(cmd.srem(podRoomsKey(id), ...stale));
        }
        // A stopped process with nothing left is forgotten (unless it came back meanwhile).
        if (found.length === before)
          await track(scripts.tzForgetPod(podsKey, podKey(id), podRoomsKey(id), id));
      }
      return found;
    },

    async adoptRoom(code, from) {
      if (from === podId) return null;
      const result = await track(
        scripts.tzAdopt(
          roomKey(code),
          snapKey(code),
          publicKey,
          podRoomsKey(from),
          podRoomsKey(podId),
          podKey(from),
          from,
          podId,
          code,
          ttlMs,
        ),
      );
      generation++;
      if (!result) return null;
      const [text, value] = result;
      const snapshot = parseSnapshot(text);
      const listing = parseListing(value);
      if (!snapshot || !listing || snapshot.code !== code) {
        // Stored text that is not a room cannot be run, so the directory must not keep the code.
        problem("adopt", `the snapshot of room ${code} could not be read`);
        await track(
          scripts.tzRelease(
            roomKey(code),
            publicKey,
            podRoomsKey(podId),
            snapKey(code),
            podId,
            code,
          ),
        );
        generation++;
        return null;
      }
      held.set(code, listing);
      heldSnapshots.set(code, text);
      return snapshot;
    },

    onLost: (handler) => void lostHandlers.push(handler),
  };

  const leases: LeaseStore = {
    async acquire(name, holder, ttlMs) {
      if (!name || !holder || !Number.isFinite(ttlMs) || ttlMs < 1)
        throw new Error("a lease needs a name, a holder and a lifetime of at least 1 ms");
      return (await track(scripts.tzLease(leaseKey(name), holder, Math.ceil(ttlMs)))) === 1;
    },
    async release(name, holder) {
      await track(scripts.tzLeaseRelease(leaseKey(name), holder));
    },
  };

  const backplane: RedisBackplane = {
    podId,
    bus,
    failover,
    leases,

    async claimRoom(listing) {
      claiming.add(listing.code);
      let result: number;
      try {
        result = await track(
          scripts.tzClaim(
            roomKey(listing.code),
            publicKey,
            podRoomsKey(listing.owner),
            encode(listing),
            ttlMs,
            flag(listing),
            listing.createdAt,
            listing.code,
          ),
        );
      } finally {
        claiming.delete(listing.code);
      }
      generation++;
      if (result !== 1) return false;
      if (listing.owner === podId) held.set(listing.code, { ...listing });
      return true;
    },

    async updateRoom(listing) {
      if (listing.owner === podId && held.has(listing.code)) held.set(listing.code, { ...listing });
      const result = await track(
        scripts.tzUpdate(
          roomKey(listing.code),
          publicKey,
          podRoomsKey(listing.owner),
          snapKey(listing.code),
          encode(listing),
          ttlMs,
          flag(listing),
          listing.createdAt,
          listing.code,
          listing.owner,
          "0",
          "",
        ),
      );
      generation++;
      // The code belongs to another process now: this process was thought stopped.
      if (result === -1 && listing.owner === podId) lose(listing.code);
    },

    async releaseRoom(code, owner) {
      if (owner === podId) {
        held.delete(code);
        heldSnapshots.delete(code);
      }
      await track(
        scripts.tzRelease(roomKey(code), publicKey, podRoomsKey(owner), snapKey(code), owner, code),
      );
      generation++;
    },

    async findRoom(code) {
      return parseListing(await track(cmd.get(roomKey(code))));
    },

    async publicRooms(limit) {
      const now = Date.now();
      if (
        cached &&
        cached.generation === generation &&
        cached.limit === limit &&
        now - cached.at < listCacheMs
      )
        return structuredClone(cached.value);
      if (!inflight || inflight.generation !== generation || inflight.limit !== limit) {
        const started = generation;
        const promise = readPublic(limit);
        const mine = { generation: started, limit, promise };
        inflight = mine;
        void promise.then(
          (value) => {
            if (inflight === mine) inflight = null;
            // A change made while the read was on its way may not be in it: do not keep it.
            if (generation === started)
              cached = { generation: started, at: Date.now(), limit, value };
          },
          () => {
            if (inflight === mine) inflight = null;
          },
        );
      }
      return structuredClone(await inflight.promise);
    },

    ready(timeoutMs = 10_000) {
      if (up) return Promise.resolve();
      return new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          const at = waiters.findIndex((w) => w.timer === timer);
          if (at >= 0) waiters.splice(at, 1);
          reject(new Error("the store did not answer in time"));
        }, timeoutMs);
        waiters.push({ resolve, reject, timer });
      });
    },

    heartbeat,

    crash() {
      crashed = true;
      closing = true;
      up = false;
      clearInterval(healthTimer);
      clearInterval(renewTimer);
      clearInterval(beatTimer);
      if (soon) clearTimeout(soon);
      for (const waiter of waiters.splice(0)) {
        clearTimeout(waiter.timer);
        waiter.reject(new Error("the backplane crashed"));
      }
      cmd.disconnect();
      sub.disconnect();
    },

    isUp: () => up,
    onStatus: (handler) => void statusHandlers.push(handler),
    held: () => held.size,

    async renew() {
      await renew();
    },

    async drain() {
      if (draining) return;
      draining = true;
      clearInterval(renewTimer);
      const rooms = [...held.values()];
      held.clear();
      heldSnapshots.clear();
      if (!rooms.length || cmd.status !== "ready") return;
      const pipeline = cmd.pipeline();
      for (const room of rooms)
        (pipeline as unknown as Scripts).tzRelease(
          roomKey(room.code),
          publicKey,
          podRoomsKey(podId),
          snapKey(room.code),
          podId,
          room.code,
        );
      await Promise.race([
        track(pipeline.exec()).catch((error: unknown) => problem("drain", error)),
        new Promise<void>((resolve) => setTimeout(resolve, 2_000).unref()),
      ]);
      generation++;
    },

    async handOver() {
      if (draining) return 0;
      const count = held.size;
      const within = (work: Promise<unknown>, ms: number): Promise<unknown> =>
        Promise.race([work, new Promise<void>((resolve) => setTimeout(resolve, ms).unref())]);
      // The last renewal gives each room and its snapshot a full lifetime for the others to adopt
      // it in, and puts back what the store lost. A store that cannot answer must not hold up a stop.
      if (up && count) await within(renew(), HAND_OVER_WAIT_MS);
      draining = true;
      handedOver = true;
      // The rooms are not this process's to report on any more: nothing is told as lost.
      held.clear();
      heldSnapshots.clear();
      clearInterval(renewTimer);
      clearInterval(beatTimer);
      if (cmd.status !== "ready") return count;
      // A heartbeat that was already on its way must not land after the removal below.
      const settleBy = Date.now() + 1_000;
      while (pending > 0 && Date.now() < settleBy)
        await new Promise<void>((resolve) => setTimeout(resolve, 1));
      await within(
        track(cmd.del(podKey(podId))).then(
          () => undefined,
          (error: unknown) => problem("hand over", error),
        ),
        HAND_OVER_WAIT_MS,
      );
      generation++;
      return count;
    },

    async idle() {
      // Commands first; then a message through the store, which arrives after every message that
      // was published before it. Handling a message may send more, so go round until it is quiet.
      for (let round = 0; round < 50; round++) {
        const before = activity;
        while (pending > 0) await new Promise<void>((resolve) => setTimeout(resolve, 1));
        if (up) await roundTrip();
        while (pending > 0) await new Promise<void>((resolve) => setTimeout(resolve, 1));
        if (activity === before && pending === 0) return;
      }
    },

    activity: () => activity,

    async close() {
      await backplane.drain();
      closing = true;
      up = false;
      clearInterval(healthTimer);
      clearInterval(renewTimer);
      clearInterval(beatTimer);
      if (soon) clearTimeout(soon);
      // A process that stops by itself takes its heartbeat away: nobody waits for it to expire.
      if (!crashed && cmd.status === "ready")
        await Promise.race([
          (handedOver
            ? cmd.pipeline().del(podKey(podId))
            : cmd.pipeline().del(podKey(podId)).srem(podsKey, podId)
          )
            .exec()
            .catch((error: unknown) => problem("leave", error)),
          new Promise<void>((resolve) => setTimeout(resolve, 1_000).unref()),
        ]);
      for (const waiter of waiters.splice(0)) {
        clearTimeout(waiter.timer);
        waiter.reject(new Error("the backplane was closed"));
      }
      await Promise.allSettled([cmd.quit(), sub.quit()]);
      cmd.disconnect();
      sub.disconnect();
    },
  };

  // Renewal: the store forgets a room whose owner stopped renewing it (a dead process), so a live
  // owner renews every room it holds, and puts one back that the store lost (a store that restarted
  // empty, or a gap longer than the expiry).
  async function renew(): Promise<void> {
    if (!up || draining || !held.size) return;
    const pipeline = cmd.pipeline();
    const codes: string[] = [];
    for (const room of held.values()) {
      codes.push(room.code);
      (pipeline as unknown as Scripts).tzUpdate(
        roomKey(room.code),
        publicKey,
        podRoomsKey(podId),
        snapKey(room.code),
        encode(room),
        ttlMs,
        flag(room),
        room.createdAt,
        room.code,
        podId,
        "1",
        heldSnapshots.get(room.code) ?? "",
      );
    }
    try {
      const results = (await track(pipeline.exec())) ?? [];
      results.forEach(([error, result], i) => {
        if (error) return problem("renew", error);
        if (result === 2) problem("restored", `room ${codes[i]} was missing from the directory`);
        if (result === -1) {
          // The room still runs here, but the directory belongs to another process now: say so once.
          problem("conflict", `room ${codes[i]} is owned by another process`);
          lose(codes[i] ?? "");
        }
      });
      if (results.some(([, result]) => result === 2)) generation++;
    } catch (error) {
      problem("renew", error);
    }
  }
  const renewTimer = setInterval(() => void renew(), renewMs);
  renewTimer.unref();

  return backplane;
}
