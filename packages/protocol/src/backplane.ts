/**
 * What server processes share when more than one of them serves the same rooms.
 *
 * Every room is run by exactly one process, its owner: the room rules in `server-room.ts` stay
 * single-writer, so nothing here is a lock or a vote. The processes only have to agree on which
 * room codes are taken, and on what the public room list shows. That agreement is the room
 * directory, and this interface is its whole surface.
 *
 * Beside the directory there is the frame bus (`FrameBus`): the way one process hands a page's frames
 * to the process that owns the room and gets the room's frames back. Only a backplane that
 * connects several processes has a bus; one process has none and never routes.
 *
 * There are two kinds of implementation. `createMemoryBackplane` (below) keeps the directory in
 * the process: it is what one process, a single-file build or a test uses, and it answers at once.
 * The server's Redis-compatible one (`apps/server/src/backplane-redis.ts`) has to wait for its
 * store; every method may therefore return a promise (`MaybeAsync`), and the room model works with
 * both.
 *
 * Nothing here touches the DOM, the network or any other package.
 */
import type { PublicRoomInfo, RoomVisibility, ServerSeat } from "./server";

/** A value, or a promise of it. */
export type MaybeAsync<T> = T | Promise<T>;

/** Whether a `MaybeAsync` value still has to be awaited. */
export function isPromise<T>(value: MaybeAsync<T>): value is Promise<T> {
  return (
    typeof value === "object" &&
    value !== null &&
    "then" in value &&
    typeof (value as { then: unknown }).then === "function"
  );
}

/**
 * Runs `next` with the value: at once for a plain value, when it arrives for a promise. A server
 * that talks to a memory backplane therefore keeps answering inside the call that asked, which is
 * what the page's tests and the reference model rely on.
 */
export function after<T, R>(value: MaybeAsync<T>, next: (value: T) => R): R | Promise<R> {
  return isPromise(value) ? value.then(next) : next(value);
}

/** What the directory knows of one room: enough to refuse a taken code and to draw the list. */
export interface RoomListing {
  code: string;
  /** The process that runs the room (`Backplane.podId` of that process). */
  owner: string;
  visibility: RoomVisibility;
  /** Wall-clock milliseconds; the list shows the newest room first. */
  createdAt: number;
  /** Whether joining needs a password. The password itself never reaches the directory. */
  locked: boolean;
  /** The host's display name, already cut to its limit. */
  host: string;
  players: number;
  spectators: number;
  /** The rules' mode name, empty when the host's rules carry none. */
  mode: string;
  /** Someone is connected now. A room whose seats are all held is kept but not listed. */
  present: boolean;
}

/** The public rooms a page is shown, newest first, and how many are listed in all. */
export interface PublicListing {
  rooms: RoomListing[];
  total: number;
}

/**
 * What one process says to another over the bus. A page is connected to one process (its front);
 * its room may be run by another (the owner). The front keeps a link per page that is in a room
 * on another process, and the owner runs that page as a connection of its own.
 *
 * Front to owner: `open` (seat this page: `frame` is its `join` frame), `frame` (a later frame of
 * the page, as text), `close` (the page's connection ended, or it left the room).
 * Owner to front: `back` (a frame for the page), `seated` (the `open` was answered with a seat),
 * `left` (the page is not in a room: its `open` was refused, or it was kicked, or the room closed), `drop` (the owner ended the connection: the front ends the page's too).
 * To every other process: `evict` (a page with this player id connected here: end yours) and
 * `release` (this player asked for another room: give up a seat held for it, except in `except`).
 */
export type BusMessage =
  | { k: "open"; link: string; id: string; name: string; frame: string }
  | { k: "frame"; link: string; text: string }
  | { k: "close"; link: string }
  | { k: "back"; link: string; text: string }
  | { k: "seated"; link: string }
  | { k: "left"; link: string }
  | { k: "drop"; link: string }
  | { k: "evict"; id: string }
  | { k: "release"; id: string; except: string };

/**
 * Messages between processes. Delivery is in order from one process to another and at most once;
 * a message that may have been lost is reported through `onReset`, and the room model then ends
 * every connection that depended on the bus (the pages reconnect and rejoin), so nothing is left
 * half-linked.
 */
export interface FrameBus {
  /** To one process. Fire and forget: a failure is a reset. */
  send(to: string, message: BusMessage): void;
  /** To every other process. */
  broadcast(message: BusMessage): void;
  /** Called for every message that arrives, with the sender's `podId`. */
  onMessage(handler: (from: string, message: BusMessage) => void): void;
  /** Called when messages may have been lost (the connection to the store dropped or a send failed). */
  onReset(handler: () => void): void;
}

/**
 * Everything of a room that is not a connection: what another process needs to run the room when
 * its owner has died. The owner writes a snapshot after every change that the directory is told
 * of. The password is the stored form (the hash), never the text a player typed.
 */
export interface RoomSnapshot {
  code: string;
  hostId: string;
  seed: number;
  settings: Record<string, unknown>;
  password: string;
  visibility: RoomVisibility;
  createdAt: number;
  /** The roster as the room listed it, host first. Every seat comes back held, whatever it was. */
  seats: ServerSeat[];
}

/** A room in the directory whose owner is a dead process. */
export interface Orphan {
  code: string;
  owner: string;
}

/**
 * What a backplane adds when processes can die: a way to tell that a process has stopped, to find
 * the rooms it left, and to take one over exactly once. Present only with a bus.
 *
 * A process is dead when its heartbeat is gone, not when a message to it fails: a process that is
 * only slow still owns its rooms, and one that comes back finds out through `onLost`.
 */
export interface Failover {
  /** Stores the room's snapshot, only while `owner` is still the room's owner. */
  saveSnapshot(code: string, owner: string, snapshot: RoomSnapshot): MaybeAsync<void>;
  /** Which of these processes have stopped. A process that is not known counts as stopped. */
  deadPods(podIds: readonly string[]): MaybeAsync<string[]>;
  /** Rooms whose owner has stopped, at most `limit` of them. */
  orphans(limit: number): MaybeAsync<Orphan[]>;
  /**
   * Makes this process the owner of a room whose owner `from` has stopped, and returns its
   * snapshot. Atomic: of two processes adopting one room, one gets the snapshot and the other
   * null. Null too, and nothing changed, when `from` is not the room's owner or is not dead. A
   * dead owner's room that has no snapshot is removed from the directory (nobody can run it), and
   * the answer is null.
   */
  adoptRoom(code: string, from: string): MaybeAsync<RoomSnapshot | null>;
  /**
   * Called with the code of a room this process owned when the directory shows that another
   * process owns it now (this process was thought dead and its room was adopted).
   */
  onLost(handler: (code: string) => void): void;
}

/**
 * Named leases and one-time claims in the store that the processes share. A lease says that one
 * process at a time does a job (the janitor); a claim is a lease nobody renews, so a thing happens
 * once (the digest of a day). Both are the same call.
 */
export interface LeaseStore {
  /**
   * Takes the lease `name` for `holder` for `ttlMs` milliseconds, or, when `holder` already has it,
   * makes it last another `ttlMs` from now. Resolves to whether `holder` holds it afterwards. A
   * lease nobody renews is free again after `ttlMs`. Atomic: of two holders asking for a free
   * lease, one gets it. Rejects when the store cannot be asked, which says nothing about who holds
   * the lease.
   */
  acquire(name: string, holder: string, ttlMs: number): MaybeAsync<boolean>;
  /** Frees the lease, only while `holder` holds it. A lease that is free or held by another is left alone. */
  release(name: string, holder: string): MaybeAsync<void>;
}

/**
 * What one server process uses to share rooms with the others: the room directory, the snapshots
 * that let another process take a room over, and, when there are several processes, the frame bus.
 */
export interface Backplane {
  /** Names this process in `RoomListing.owner`; unique among the processes that share a directory. */
  readonly podId: string;
  /**
   * Takes the room's code for its owner. Resolves to false, and changes nothing, when a room with
   * that code is already in the directory. Atomic: of two processes claiming one code, one wins.
   */
  claimRoom(listing: RoomListing): MaybeAsync<boolean>;
  /** Replaces the listing of a room, only when `listing.owner` is still the room's owner. */
  updateRoom(listing: RoomListing): MaybeAsync<void>;
  /** Removes a room, only when `owner` is still its owner. A code that is not there is ignored. */
  releaseRoom(code: string, owner: string): MaybeAsync<void>;
  /** The listing of one room, or null when the code is free. */
  findRoom(code: string): MaybeAsync<RoomListing | null>;
  /** The public rooms with someone connected, newest first, at most `limit` of them. */
  publicRooms(limit: number): MaybeAsync<PublicListing>;
  /** Present only when other processes share this directory: the way to reach them. */
  readonly bus?: FrameBus;
  /** Present with a bus when a process that dies can have its rooms adopted. */
  readonly failover?: Failover;
  /** Present when other processes share the store: leases and claims between them. */
  readonly leases?: LeaseStore;
}

/** The row of the page's room list for a listing. */
export function toPublicRoomInfo(listing: RoomListing): PublicRoomInfo {
  return {
    code: listing.code,
    host: listing.host,
    players: listing.players,
    spectators: listing.spectators,
    mode: listing.mode,
    locked: listing.locked,
  };
}

/** Whether a listing belongs on the public list. */
export const isListed = (listing: RoomListing): boolean =>
  listing.visibility === "public" && listing.present;

/** The public list of a set of listings, newest first. Equal times keep the order they were given in. */
export function publicListingOf(listings: Iterable<RoomListing>, limit: number): PublicListing {
  const listed = [...listings].filter(isListed).sort((a, b) => b.createdAt - a.createdAt);
  return { rooms: listed.slice(0, Math.max(0, limit)), total: listed.length };
}

/** A copy the way a store would hand it out; this package has no `structuredClone`. */
const copyOf = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** The directory of one process: nothing is shared, and every answer is immediate. */
export function createMemoryBackplane(
  podId = "local",
  directory: Map<string, RoomListing> = new Map(),
): Backplane {
  return {
    podId,
    claimRoom(listing) {
      if (directory.has(listing.code)) return false;
      directory.set(listing.code, { ...listing });
      return true;
    },
    updateRoom(listing) {
      if (directory.get(listing.code)?.owner === listing.owner)
        directory.set(listing.code, { ...listing });
    },
    releaseRoom(code, owner) {
      if (directory.get(code)?.owner === owner) directory.delete(code);
    },
    findRoom(code) {
      const found = directory.get(code);
      return found ? { ...found } : null;
    },
    publicRooms(limit) {
      const { rooms, total } = publicListingOf(directory.values(), limit);
      return { rooms: rooms.map((room) => ({ ...room })), total };
    },
  };
}

/**
 * The leases of one store held in memory: what tests use for several holders, with the clock they
 * pass in. Expiry is read at every call, so a lease nobody renews is free once the clock passes it.
 */
export function createMemoryLeaseStore(clock: () => number = () => Date.now()): LeaseStore {
  const leases = new Map<string, { holder: string; until: number }>();
  return {
    acquire(name, holder, ttlMs) {
      const now = clock();
      const current = leases.get(name);
      if (current && current.until > now && current.holder !== holder) return false;
      leases.set(name, { holder, until: now + ttlMs });
      return true;
    },
    release(name, holder) {
      if (leases.get(name)?.holder === holder) leases.delete(name);
    },
  };
}

/**
 * Several processes in one: a shared directory and a bus that delivers in order, one message at a
 * time, after the sender's call has returned (as a real store would). It is what the cluster tests
 * and the differential test use; production uses the Redis-compatible backplane of the server.
 */
export interface MemoryCluster {
  /** The backplane of one process; asking twice for one id gives the same object. */
  pod(podId: string): Backplane;
  /** Pretends messages to and from this process may have been lost. */
  reset(podId: string): void;
  /**
   * Stops a process the way a crash does: its heartbeat is gone, messages to it and from it are
   * dropped, and its rooms are left in the directory for another process to adopt.
   */
  kill(podId: string): void;
  /**
   * A stopped process runs again (it was only paused). Messages may have been lost, and a room it
   * owned that another process adopted meanwhile is reported through `onLost`.
   */
  revive(podId: string): void;
  isAlive(podId: string): boolean;
  /** Messages on their way (0 once everything is delivered). */
  inFlight(): number;
  /** Holds every message back, as a slow network would, until `resume`. */
  pause(): void;
  resume(): void;
}

/**
 * Several processes simulated in one: every `pod` shares one directory, and bus messages arrive
 * asynchronously.
 */
export function createMemoryCluster(): MemoryCluster {
  const directory = new Map<string, RoomListing>();
  const snapshots = new Map<string, RoomSnapshot>();
  const dead = new Set<string>();
  /** The rooms each process claimed or took over and has not given up: what a revived one checks. */
  const owned = new Map<string, Set<string>>();
  const lostHandlers = new Map<string, Array<(code: string) => void>>();
  const pods = new Map<
    string,
    {
      backplane: Backplane;
      handlers: Array<(from: string, m: BusMessage) => void>;
      resets: Array<() => void>;
    }
  >();
  const queue: Array<() => void> = [];
  let running = false;
  let paused = false;

  const run = (): void => {
    while (queue.length) queue.shift()?.();
    running = false;
  };
  const schedule = (): void => {
    if (running || paused || !queue.length) return;
    running = true;
    void Promise.resolve().then(run);
  };
  const enqueue = (task: () => void): void => {
    queue.push(task);
    schedule();
  };

  function pod(podId: string): Backplane {
    const known = pods.get(podId);
    if (known) return known.backplane;
    const handlers: Array<(from: string, m: BusMessage) => void> = [];
    const resets: Array<() => void> = [];
    const deliverTo = (to: string, message: BusMessage): void => {
      // A message is copied the way a wire would copy it.
      const copy = JSON.parse(JSON.stringify(message)) as BusMessage;
      enqueue(() => {
        // A stopped process neither sends nor receives (checked when the message is delivered).
        if (dead.has(podId) || dead.has(to)) return;
        for (const handler of pods.get(to)?.handlers ?? []) handler(podId, copy);
      });
    };
    const bus: FrameBus = {
      send: (to, message) => deliverTo(to, message),
      broadcast: (message) => {
        for (const other of pods.keys()) if (other !== podId) deliverTo(other, message);
      },
      onMessage: (handler) => void handlers.push(handler),
      onReset: (handler) => void resets.push(handler),
    };
    const base = createMemoryBackplane(podId, directory);
    const mine = (): Set<string> => {
      let set = owned.get(podId);
      if (!set) owned.set(podId, (set = new Set()));
      return set;
    };
    /** Tells the process, once, that a room it held belongs to another process now. */
    const lose = (code: string): void => {
      if (!mine().delete(code)) return;
      for (const handler of lostHandlers.get(podId) ?? []) handler(code);
    };
    const failover: Failover = {
      saveSnapshot(code, owner, snapshot) {
        const current = directory.get(code)?.owner;
        if (current === owner) snapshots.set(code, copyOf(snapshot));
        else if (current !== undefined && owner === podId) lose(code);
      },
      // A process that was never started counts as stopped, as one with no heartbeat does.
      deadPods: (podIds) => podIds.filter((id) => dead.has(id) || !pods.has(id)),
      orphans(limit) {
        const found: Orphan[] = [];
        for (const listing of directory.values()) {
          if (found.length >= limit) break;
          if (dead.has(listing.owner)) found.push({ code: listing.code, owner: listing.owner });
        }
        return found;
      },
      adoptRoom(code, from) {
        const listing = directory.get(code);
        if (!listing || listing.owner !== from || !dead.has(from)) return null;
        const snapshot = snapshots.get(code);
        if (!snapshot) {
          directory.delete(code);
          owned.get(from)?.delete(code);
          return null;
        }
        // Not listed until someone is in it; the old owner keeps its claim in `owned`, which is
        // what tells it (once) that the room is gone if it comes back.
        directory.set(code, { ...listing, owner: podId, present: false });
        mine().add(code);
        return copyOf(snapshot);
      },
      onLost(handler) {
        const list = lostHandlers.get(podId) ?? [];
        list.push(handler);
        lostHandlers.set(podId, list);
      },
    };
    const backplane: Backplane = {
      ...base,
      claimRoom(listing) {
        const claimed = base.claimRoom(listing) as boolean;
        if (claimed && listing.owner === podId) mine().add(listing.code);
        return claimed;
      },
      updateRoom(listing) {
        base.updateRoom(listing);
        // A process that still runs a room that another process adopted is told.
        if (listing.owner === podId && directory.get(listing.code)?.owner !== podId)
          lose(listing.code);
      },
      releaseRoom(code, owner) {
        if (directory.get(code)?.owner === owner) {
          snapshots.delete(code);
          owned.get(owner)?.delete(code);
        }
        base.releaseRoom(code, owner);
      },
      bus,
      failover,
    };
    pods.set(podId, { backplane, handlers, resets });
    return backplane;
  }

  return {
    pod,
    reset: (podId) => {
      for (const handler of pods.get(podId)?.resets ?? []) handler();
    },
    kill: (podId) => void dead.add(podId),
    revive: (podId) => {
      if (!dead.delete(podId)) return;
      for (const handler of pods.get(podId)?.resets ?? []) handler();
      for (const code of [...(owned.get(podId) ?? [])]) {
        if (directory.get(code)?.owner === podId) continue;
        owned.get(podId)?.delete(code);
        for (const handler of lostHandlers.get(podId) ?? []) handler(code);
      }
    },
    isAlive: (podId) => !dead.has(podId),
    inFlight: () => queue.length,
    pause: () => {
      paused = true;
    },
    resume: () => {
      paused = false;
      schedule();
    },
  };
}
