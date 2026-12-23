/**
 * The room rules of TetriZZ's own server, as a small in-memory model that speaks the wire protocol
 * of `server.ts`. It is the written-down behaviour the real server must show, and the stand-in the
 * client adapter is tested against.
 *
 * What the model decides: who may enter (room code, password, version), who is a player and who a
 * spectator, who is host and who takes over, which events reach whom, how long a dropped player's
 * seat is held, when a room ends. What it leaves to the real server: sockets, limits per address,
 * heartbeats, the database and logging. The password check is a hook (`passwords`): the model
 * compares plain text, the real server plugs in a salted hash.
 *
 * When the backplane has a bus (several processes share the rooms), a page may be connected to a
 * process other than the one that runs its room. That process (the front) keeps a link for the page
 * and passes its frames to the room's owner, which runs the page as a connection of its own and
 * sends the room's frames back. The room rules stay in one place, the owner; the front only relays.
 *
 * Nothing here touches the DOM, the network or any other package.
 */
import {
  after,
  createMemoryBackplane,
  isPromise,
  publicListingOf,
  toPublicRoomInfo,
  type Backplane,
  type BusMessage,
  type MaybeAsync,
  type RoomListing,
  type RoomSnapshot,
} from "./backplane";
import { keyMatchesId } from "./identity";
import { nextHostCandidate } from "./room";
import {
  parseClientMessage,
  SERVER_LIST_COOLDOWN_MS,
  SERVER_LIST_LIMIT,
  SERVER_MAX_NAME,
  SERVER_PLAYER_LIMIT,
  SERVER_SEAT_GRACE_MS,
  type ClientToServer,
  type PublicRoomInfo,
  type RoomVisibility,
  type ServerRefusal,
  type ServerSeat,
  type ServerToClient,
} from "./server";
import { checkPeerVersion, PROTOCOL_VERSION } from "./version";

/** The clock, limits and collaborators of the room rules. Every field has a default. */
export interface ReferenceServerOptions {
  /** Wall-clock milliseconds, written into a seat as `joined`. */
  now?: () => number;
  /** A fresh match seed for a room whose creator sent none. */
  newSeed?: () => number;
  /** Rooms open at once; a further `create` is refused as `busy`. */
  maxRooms?: number;
  /**
   * How long the seat of a player whose connection dropped is held, in milliseconds (default
   * `SERVER_SEAT_GRACE_MS`). Zero removes the seat at once.
   */
  graceMs?: number;
  /** Runs `task` after `ms`; returns the function that cancels it. Defaults to `setTimeout`. */
  later?: (task: () => void, ms: number) => () => void;
  /** How a room's password is stored and checked. Defaults to plain text. */
  passwords?: PasswordRules;
  /** The shortest time between two `list` requests of one connection (default `SERVER_LIST_COOLDOWN_MS`). */
  listCooldownMs?: number;
  /**
   * What this process shares with other server processes: which room codes are taken and what the
   * public list shows. Defaults to a directory kept in this process.
   */
  backplane?: Backplane;
  /**
   * Called when the backplane fails (a call that threw or a promise that rejected). The page that
   * was waiting on it is told `busy`; a failed directory update is only reported.
   */
  onBackplaneError?: (error: unknown, what: string) => void;
}

/** What the server holds, counted for the operator. Rooms are counted whether or not anyone is connected. */
export interface RoomStats {
  total: number;
  public: number;
  private: number;
  /** Rooms with a password, public or private. */
  locked: number;
}

/** Storing and checking room passwords; a real server keeps only a salted hash. */
export interface PasswordRules {
  /** The form to keep for a typed password (never called with an empty one). */
  hash(plain: string): string;
  /** Whether a typed password matches what `hash` returned. */
  verify(plain: string, stored: string): boolean;
}

const plainPasswords: PasswordRules = {
  hash: (plain) => plain,
  verify: (plain, stored) => plain === stored,
};

/** One connected page, as the transport under the server sees it. */
export interface ServerLink {
  /** A text frame arrived from the page. */
  receive(text: string): void;
  /** The connection ended. Safe to call twice. */
  close(): void;
}

/** The room rules of one server process. */
export interface ReferenceServer {
  /** A page connected. `send` writes a text frame to it; `onClosed` runs when the server ends it. */
  connect(send: (text: string) => void, onClosed?: () => void): ServerLink;
  /** The rooms this process runs. */
  roomCount(): number;
  /** The rooms this process runs, by visibility and password; never the passwords themselves. */
  roomStats(): RoomStats;
  /** The public rooms this process runs, as the list shows them (newest first, at most `SERVER_LIST_LIMIT`). */
  publicRooms(): { rooms: PublicRoomInfo[]; total: number };
  /** The seats of one room as a roster would list them, or null when the room does not exist. */
  seatsOf(code: string): ServerSeat[] | null;
  /**
   * Links to other processes: `remote` pages of this process whose room another process runs,
   * `attached` pages of other processes that this process runs. Both are 0 without a bus.
   */
  links(): { remote: number; attached: number };
  /**
   * This process is stopping: every page of another process that this process runs is told to end
   * (`drop`), so its front ends the page's connection and the page reconnects and joins again. Without
   * a bus there is nothing attached and this does nothing.
   */
  endAttached(): void;
  /**
   * One round of looking after the processes this one depends on; the server calls it every few
   * seconds. Pages linked to a room of a stopped process are ended (they reconnect and join
   * again), pages of a stopped process that this process runs are let go (their seats are held),
   * and rooms whose owner has stopped are adopted from their snapshots. Does nothing without a
   * backplane that can fail over. Never rejects.
   */
  sweep(): Promise<SweepReport>;
  /** Counters since this process started, for the metrics. */
  failoverStats(): FailoverStats;
}

/** What one `sweep` did. */
export interface SweepReport {
  adopted: number;
  /** Pages of this process that were linked to a room of a stopped process. */
  linksEnded: number;
  /** Pages of a stopped process that this process ran. */
  attachedEnded: number;
}

/** Counts of what happened when processes stopped. */
export interface FailoverStats {
  /** Rooms this process took over from a stopped process. */
  adopted: number;
  /** Rooms this process ran that another process adopted while this one was thought stopped. */
  abandoned: number;
  /** Linked pages ended because the process that ran their room stopped. */
  linksEnded: number;
}

interface Connection {
  id: string;
  name: string;
  greeted: boolean;
  open: boolean;
  room: Room | null;
  /** When this connection last asked for the list, for the cooldown; null before the first. */
  lastListAt: number | null;
  /** A frame of this connection is waiting on the backplane; later frames wait behind it. */
  busy: boolean;
  /** Frames that arrived while `busy`, in order. */
  backlog: string[];
  /** The process that runs this page's room and the link to it, when that is not this process. */
  remote: { owner: string; link: string } | null;
  /** A join passed to another process is waiting for its answer; later frames wait behind it. */
  awaiting: { resolve: () => void; cancel: () => void } | null;
  /** Runs when the page stops being in a room while its connection goes on (set for linked pages). */
  onLeft: (() => void) | null;
  send(message: ServerToClient): void;
  /** Writes a frame that is already text (the owner's, passed on). */
  sendRaw(text: string): void;
  end(): void;
}

/** What a connection opened for a page of another process starts with: it is greeted already. */
interface Preset {
  id: string;
  name: string;
  onLeft: () => void;
}

/** A connection as the code that opened it drives it. */
interface OpenedConnection extends ServerLink {
  /** Whether the page has a seat in a room now. */
  inRoom(): boolean;
}

/** One seat of a room: its roster entry, and the connection that holds it (null while it is held). */
interface Entry {
  seat: ServerSeat;
  conn: Connection | null;
  /** Cancels the end of the hold; set only while `conn` is null. */
  cancelHold: (() => void) | null;
}

interface Room {
  code: string;
  hostId: string;
  seed: number;
  settings: Record<string, unknown>;
  /** The stored form of the password; empty when the room has none. */
  password: string;
  visibility: RoomVisibility;
  createdAt: number;
  seats: Map<string, Entry>;
}

const DEFAULT_MAX_ROOMS = 200;

/** How long a page's join waits for the process that runs the room before its connection is ended. */
const OWNER_ANSWER_MS = 10_000;

/** Frames one connection may have waiting on the backplane before it is cut off. */
const MAX_BACKLOG = 64;

/** The most rooms one `sweep` adopts, so that one process does not take a dead one's rooms alone. */
const ADOPT_PER_SWEEP = 25;

// This package is built without DOM or Node types; the default timer is the host's own.
declare function setTimeout(task: () => void, ms: number): unknown;
declare function clearTimeout(handle: unknown): void;

/** Creates the room rules of one process. */
export function createReferenceServer(options: ReferenceServerOptions = {}): ReferenceServer {
  const now = options.now ?? (() => Date.now());
  const newSeed = options.newSeed ?? (() => Math.floor(Math.random() * 0x7fffffff));
  const maxRooms = options.maxRooms ?? DEFAULT_MAX_ROOMS;
  const graceMs = Math.max(0, options.graceMs ?? SERVER_SEAT_GRACE_MS);
  const passwords = options.passwords ?? plainPasswords;
  const listCooldownMs = Math.max(0, options.listCooldownMs ?? SERVER_LIST_COOLDOWN_MS);
  const later =
    options.later ??
    ((task: () => void, ms: number): (() => void) => {
      const handle = setTimeout(task, ms);
      return () => clearTimeout(handle);
    });
  const rooms = new Map<string, Room>();
  const byId = new Map<string, Connection>();
  /** The room that holds the seat of each player whose connection dropped. */
  const heldIn = new Map<string, Room>();
  const backplane = options.backplane ?? createMemoryBackplane();
  const reportBackplane = options.onBackplaneError ?? (() => {});
  const bus = backplane.bus;
  const failover = bus ? backplane.failover : undefined;
  const stats: FailoverStats = { adopted: 0, abandoned: 0, linksEnded: 0 };
  /** Pages of this process whose room another process runs, by link id. */
  const links = new Map<string, Connection>();
  let linkSeq = 0;
  /** Pages of other processes that this process runs as connections of its own, by sender and link. */
  const attached = new Map<
    string,
    { link: OpenedConnection; quiet: boolean; from: string; remoteLink: string }
  >();

  /** A directory write nobody waits for: a failure is reported, never thrown at the page. */
  function settle(result: MaybeAsync<unknown>, what: string): void {
    if (isPromise(result)) result.catch((error: unknown) => reportBackplane(error, what));
  }

  /** Calls the backplane for a page that waits for the answer; a failure answers it `busy`. */
  function viaBackplane<T>(
    conn: Connection,
    rid: number | undefined,
    what: string,
    call: () => MaybeAsync<T>,
    next: (value: T) => void | Promise<void>,
  ): void | Promise<void> {
    const fail = (error: unknown): void => {
      reportBackplane(error, what);
      refuse(conn, rid, "busy");
    };
    let result: MaybeAsync<T>;
    try {
      result = call();
    } catch (error) {
      return fail(error);
    }
    if (!isPromise(result)) return next(result);
    return result.then(next, fail).catch((error: unknown) => reportBackplane(error, what));
  }

  const rosterOf = (room: Room): ServerSeat[] =>
    [...room.seats.values()]
      .map((entry) => entry.seat)
      .sort((a, b) => {
        const ah = a.id === room.hostId ? 0 : 1;
        const bh = b.id === room.hostId ? 0 : 1;
        return ah - bh || a.state.joined - b.state.joined;
      });

  const toAll = (room: Room, message: ServerToClient, exceptId?: string): void => {
    for (const [id, entry] of room.seats)
      if (entry.conn && id !== exceptId) entry.conn.send(message);
  };

  /** Tells everyone connected the roster, and the directory what the room looks like now. */
  const pushRoster = (room: Room): void => {
    toAll(room, { t: "roster", host: room.hostId, players: rosterOf(room) });
    syncListing(room);
  };

  const playerCount = (room: Room): number =>
    [...room.seats.values()].filter((e) => e.seat.state.role === "player").length;

  /** The page's seat is gone but its connection goes on; a page of another process is told. */
  function unseat(conn: Connection): void {
    if (!conn.room) return;
    conn.room = null;
    conn.onLeft?.();
  }

  /** Ends the room for everyone left in it: connected seats are told, held seats are forgotten. */
  function closeRoom(room: Room): void {
    toAll(room, { t: "closed" });
    for (const [id, entry] of room.seats) {
      entry.cancelHold?.();
      entry.cancelHold = null;
      if (entry.conn) unseat(entry.conn);
      if (heldIn.get(id) === room) heldIn.delete(id);
    }
    room.seats.clear();
    forgetRoom(room);
  }

  /** Takes a seat out of its room for good and hands the room on, or ends it. */
  function removeSeat(room: Room, id: string): void {
    const entry = room.seats.get(id);
    if (!entry) return;
    entry.cancelHold?.();
    entry.cancelHold = null;
    if (entry.conn) unseat(entry.conn);
    if (heldIn.get(id) === room) heldIn.delete(id);
    room.seats.delete(id);
    if (!room.seats.size) {
      forgetRoom(room);
      return;
    }
    if (room.hostId === id) {
      // A seat that is only held cannot take the room over: it may never come back.
      const present = rosterOf(room).filter((seat) => !seat.state.away);
      const next = nextHostCandidate(present, id);
      if (!next) return closeRoom(room);
      room.hostId = next.id;
      toAll(room, { t: "host", host: next.id });
    }
    pushRoster(room);
  }

  /** The connection of a seat ended: hold the seat for the grace period, or drop it at once. */
  function loseConnection(conn: Connection): void {
    const room = conn.room;
    if (!room) return;
    conn.room = null;
    const entry = room.seats.get(conn.id);
    if (!entry || entry.conn !== conn) return;
    if (graceMs <= 0) return removeSeat(room, conn.id);
    entry.conn = null;
    entry.seat = { ...entry.seat, state: { ...entry.seat.state, away: true } };
    heldIn.set(conn.id, room);
    startHold(room, conn.id, entry);
    pushRoster(room);
  }

  /** The seat is held for the grace period, then taken out unless its player came back. */
  function startHold(room: Room, id: string, entry: Entry): void {
    entry.cancelHold = later(() => {
      if (room.seats.get(id) === entry && !entry.conn) removeSeat(room, id);
    }, graceMs);
  }

  /**
   * Runs a room that another process ran, from its snapshot. Nobody is connected to it: every seat
   * is held for the grace period, and its players take their seats back by joining, as after a
   * dropped connection.
   */
  function installRoom(snapshot: RoomSnapshot): void {
    const room: Room = {
      code: snapshot.code,
      hostId: snapshot.hostId,
      seed: snapshot.seed,
      settings: { ...snapshot.settings },
      password: snapshot.password,
      visibility: snapshot.visibility,
      createdAt: snapshot.createdAt,
      seats: new Map(),
    };
    for (const seat of snapshot.seats) {
      const state = { ...seat.state, away: true };
      room.seats.set(seat.id, { seat: { ...seat, state }, conn: null, cancelHold: null });
    }
    rooms.set(room.code, room);
    stats.adopted++;
    // Without a grace period nobody could take a seat back, and a room with no seat is no room.
    if (graceMs <= 0 || !room.seats.size) return closeRoom(room);
    for (const [id, entry] of room.seats) {
      if (!heldIn.has(id)) heldIn.set(id, room);
      startHold(room, id, entry);
    }
    syncListing(room);
  }

  /** Takes the room over from a stopped process. Resolves to whether this process runs it now. */
  function adoptRoom(code: string, from: string): MaybeAsync<boolean> {
    if (!failover || rooms.has(code)) return false;
    return after(failover.adoptRoom(code, from), (snapshot) => {
      // The room may have been installed here while the directory was answering.
      if (!snapshot || rooms.has(code)) return false;
      installRoom(snapshot);
      return rooms.has(code);
    });
  }

  /**
   * Another process owns a room that this one still runs (this process was thought stopped, and
   * the room was adopted): the room here is over. Its pages are cut off and reconnect, and join
   * the room where it runs now. The directory is not touched; it belongs to the new owner.
   */
  function abandonRoom(code: string): void {
    const room = rooms.get(code);
    if (!room) return;
    rooms.delete(code);
    stats.abandoned++;
    for (const [id, entry] of room.seats) {
      entry.cancelHold?.();
      entry.cancelHold = null;
      if (heldIn.get(id) === room) heldIn.delete(id);
      const conn = entry.conn;
      if (!conn) continue;
      // No seat is held and nothing is announced: the room is not this process's any more.
      conn.room = null;
      conn.end();
    }
    room.seats.clear();
  }

  async function sweep(): Promise<SweepReport> {
    const report: SweepReport = { adopted: 0, linksEnded: 0, attachedEnded: 0 };
    if (!failover || !bus) return report;
    try {
      const peers = new Set<string>();
      for (const conn of links.values()) if (conn.remote) peers.add(conn.remote.owner);
      for (const record of attached.values()) peers.add(record.from);
      if (peers.size) {
        const stopped = new Set(await failover.deadPods([...peers]));
        for (const conn of [...links.values()]) {
          if (!conn.remote || !stopped.has(conn.remote.owner)) continue;
          unlink(conn);
          conn.end();
          report.linksEnded++;
        }
        for (const [key, record] of [...attached]) {
          if (!stopped.has(record.from)) continue;
          // The page is gone with its front: its seat is held, nobody is told.
          record.quiet = true;
          attached.delete(key);
          record.link.close();
          report.attachedEnded++;
        }
      }
      for (const { code, owner } of await failover.orphans(ADOPT_PER_SWEEP))
        if (await adoptRoom(code, owner)) report.adopted++;
    } catch (error) {
      reportBackplane(error, "sweep");
    }
    stats.linksEnded += report.linksEnded;
    return report;
  }

  /** A player who asks for another room gives up the seat held in the old one. */
  function releaseHeldSeat(id: string, except?: Room): void {
    const room = heldIn.get(id);
    if (room && room !== except) removeSeat(room, id);
    // The seat may be held by another process: it is told too.
    bus?.broadcast({ k: "release", id, except: except?.code ?? "" });
  }

  /** Someone is in the room now: a room whose every seat is only held is not worth showing. */
  const hasPresentSeat = (room: Room): boolean =>
    [...room.seats.values()].some((entry) => entry.conn !== null);

  /** What the directory is told of a room. */
  function listingOf(room: Room): RoomListing {
    const seats = [...room.seats.values()].map((entry) => entry.seat);
    const mode = room.settings.submode;
    return {
      code: room.code,
      owner: backplane.podId,
      visibility: room.visibility,
      createdAt: room.createdAt,
      locked: room.password !== "",
      host: (room.seats.get(room.hostId)?.seat.username ?? "").slice(0, SERVER_MAX_NAME),
      players: seats.filter((seat) => seat.state.role === "player").length,
      spectators: seats.filter((seat) => seat.state.role !== "player").length,
      mode: typeof mode === "string" ? mode.slice(0, 16) : "",
      present: hasPresentSeat(room),
    };
  }

  /** What another process needs to run the room if this one stops. */
  const snapshotOf = (room: Room): RoomSnapshot => ({
    code: room.code,
    hostId: room.hostId,
    seed: room.seed,
    settings: room.settings,
    password: room.password,
    visibility: room.visibility,
    createdAt: room.createdAt,
    seats: rosterOf(room),
  });

  /**
   * Tells the directory what a room looks like now, and a backplane that can fail over the whole
   * room. Called wherever something the room keeps can change.
   */
  function syncListing(room: Room): void {
    settle(backplane.updateRoom(listingOf(room)), "updateRoom");
    if (failover)
      settle(failover.saveSnapshot(room.code, backplane.podId, snapshotOf(room)), "saveSnapshot");
  }

  /** Removes a room this process ran, here and in the directory. */
  function forgetRoom(room: Room): void {
    rooms.delete(room.code);
    settle(backplane.releaseRoom(room.code, backplane.podId), "releaseRoom");
  }

  function publicRooms(): { rooms: PublicRoomInfo[]; total: number } {
    const { rooms: listed, total } = publicListingOf(
      [...rooms.values()].map(listingOf),
      SERVER_LIST_LIMIT,
    );
    return { rooms: listed.map(toPublicRoomInfo), total };
  }

  function roomStats(): RoomStats {
    const all = [...rooms.values()];
    const listed = all.filter((room) => room.visibility === "public").length;
    return {
      total: all.length,
      public: listed,
      private: all.length - listed,
      locked: all.filter((room) => room.password !== "").length,
    };
  }

  function refuse(conn: Connection, rid: number | undefined, reason: ServerRefusal): void {
    conn.send({ t: "refused", rid, reason });
  }

  /** Seats the connection: takes back its own held seat, or adds a new one. */
  function seatIn(room: Room, conn: Connection, name: string): void {
    const known = room.seats.get(conn.id);
    if (known) {
      known.cancelHold?.();
      known.cancelHold = null;
      const state = { ...known.seat.state };
      delete state.away;
      known.seat = { ...known.seat, username: name, state };
      known.conn = conn;
      if (heldIn.get(conn.id) === room) heldIn.delete(conn.id);
    } else {
      room.seats.set(conn.id, {
        seat: {
          id: conn.id,
          username: name,
          state: {
            role: playerCount(room) < SERVER_PLAYER_LIMIT ? "player" : "spec",
            joined: now(),
          },
        },
        conn,
        cancelHold: null,
      });
    }
    conn.room = room;
  }

  function onCreate(
    conn: Connection,
    m: Extract<ClientToServer, { t: "create" }>,
  ): void | Promise<void> {
    if (conn.room || conn.remote) return refuse(conn, m.rid, "busy");
    const code = m.room.trim().toUpperCase();
    if (!code) return refuse(conn, m.rid, "invalid");
    if (rooms.has(code)) return refuse(conn, m.rid, "exists");
    if (rooms.size >= maxRooms) return refuse(conn, m.rid, "busy");
    const seed = typeof m.settings.seed === "number" ? m.settings.seed : newSeed();
    const room: Room = {
      code,
      hostId: conn.id,
      seed,
      settings: { ...m.settings, seed },
      password: m.password ? passwords.hash(m.password) : "",
      visibility: m.visibility === "public" ? "public" : "private",
      createdAt: now(),
      seats: new Map(),
    };
    return viaBackplane(
      conn,
      m.rid,
      "claimRoom",
      () => backplane.claimRoom(listingOf(room)),
      (claimed) => {
        // The page may have gone while the directory was answering; the code is not kept for it.
        if (!conn.open) {
          if (claimed) settle(backplane.releaseRoom(code, backplane.podId), "releaseRoom");
          return;
        }
        if (!claimed) return refuse(conn, m.rid, "exists");
        releaseHeldSeat(conn.id);
        rooms.set(code, room);
        seatIn(room, conn, m.name);
        conn.send({ t: "created", rid: m.rid, room: code, host: conn.id });
        pushRoster(room);
      },
    );
  }

  /** Hands the page to the process that runs the room: its frames go there from now on. */
  function openLink(conn: Connection, owner: string, joinFrame: string): Promise<void> {
    const link = `${backplane.podId}/${++linkSeq}`;
    conn.remote = { owner, link };
    links.set(link, conn);
    bus?.send(owner, { k: "open", link, id: conn.id, name: conn.name, frame: joinFrame });
    // Frames the page sends meanwhile wait, as they would if the answer were immediate: a second
    // join must meet the outcome of the first. An owner that never answers costs the connection.
    return new Promise<void>((resolve) => {
      const cancel = later(() => conn.end(), OWNER_ANSWER_MS);
      conn.awaiting = { resolve, cancel };
    });
  }

  /** The owner answered the join (or the connection is over): the frames that waited go on. */
  function answered(conn: Connection): void {
    const waiting = conn.awaiting;
    if (!waiting) return;
    conn.awaiting = null;
    waiting.cancel();
    waiting.resolve();
  }

  /** The page no longer has a room on another process (the link is forgotten, nothing is sent). */
  function unlink(conn: Connection): void {
    if (!conn.remote) return;
    links.delete(conn.remote.link);
    conn.remote = null;
    answered(conn);
  }

  function onJoin(
    conn: Connection,
    m: Extract<ClientToServer, { t: "join" }>,
    text: string,
  ): void | Promise<void> {
    if (conn.room || conn.remote) return refuse(conn, m.rid, "busy");
    const code = m.room.trim().toUpperCase();
    const room = rooms.get(code);
    if (room) return joinHere(conn, m, room);
    if (!bus) return refuse(conn, m.rid, "not-found");
    return joinElsewhere(conn, m, text, code, 2);
  }

  /** The room is not run here: ask the directory who runs it, and take it over if that process stopped. */
  function joinElsewhere(
    conn: Connection,
    m: Extract<ClientToServer, { t: "join" }>,
    text: string,
    code: string,
    tries: number,
  ): void | Promise<void> {
    return viaBackplane(
      conn,
      m.rid,
      "findRoom",
      () => backplane.findRoom(code),
      (listing) => {
        if (!conn.open) return;
        if (!listing || listing.owner === backplane.podId) {
          // A listing of this process's own without a room here is a leftover (a room adopted a
          // moment ago is here, though).
          const here = rooms.get(code);
          return here ? joinHere(conn, m, here) : refuse(conn, m.rid, "not-found");
        }
        const owner = listing.owner;
        if (!failover) return openLink(conn, owner, text);
        return viaBackplane(
          conn,
          m.rid,
          "deadPods",
          () => failover.deadPods([owner]),
          (stopped) => {
            if (!conn.open) return;
            if (!stopped.includes(owner)) return openLink(conn, owner, text);
            return viaBackplane(
              conn,
              m.rid,
              "adoptRoom",
              () => adoptRoom(code, owner),
              (adopted) => {
                if (!conn.open) return;
                const here = rooms.get(code);
                if (here) return joinHere(conn, m, here);
                // Another process took the room first: ask the directory again, once.
                if (!adopted && tries > 1) return joinElsewhere(conn, m, text, code, tries - 1);
                return refuse(conn, m.rid, "not-found");
              },
            );
          },
        );
      },
    );
  }

  function joinHere(conn: Connection, m: Extract<ClientToServer, { t: "join" }>, room: Room): void {
    // A player who already has a seat here (held or not) was let in once, so is not asked again.
    if (room.password && !room.seats.has(conn.id)) {
      if (!m.password) return refuse(conn, m.rid, "password");
      if (!passwords.verify(m.password, room.password))
        return refuse(conn, m.rid, "wrong-password");
    }
    releaseHeldSeat(conn.id, room);
    seatIn(room, conn, m.name);
    conn.send({
      t: "joined",
      rid: m.rid,
      room: room.code,
      host: room.hostId,
      isHost: room.hostId === conn.id,
      seed: room.seed,
      settings: room.settings,
    });
    pushRoster(room);
  }

  function onList(
    conn: Connection,
    m: Extract<ClientToServer, { t: "list" }>,
  ): void | Promise<void> {
    const at = now();
    // A page that polls faster than it needs to is told to wait; the list itself is never withheld
    // from a page that asks at a sensible pace.
    if (conn.lastListAt !== null && at - conn.lastListAt < listCooldownMs)
      return refuse(conn, m.rid, "busy");
    conn.lastListAt = at;
    return viaBackplane(
      conn,
      m.rid,
      "publicRooms",
      () => backplane.publicRooms(SERVER_LIST_LIMIT),
      ({ rooms: listed, total }) =>
        conn.send({ t: "rooms", rid: m.rid, rooms: listed.map(toPublicRoomInfo), total }),
    );
  }

  function onMessage(conn: Connection, m: ClientToServer, text: string): void | Promise<void> {
    const room = conn.room;
    switch (m.t) {
      case "hello":
        return;
      case "create":
        return onCreate(conn, m);
      case "join":
        return onJoin(conn, m, text);
      case "list":
        return onList(conn, m);
      case "leave":
        if (conn.remote && bus) {
          // The owner takes the seat out; this process is done with the link at once, so the
          // page's next frame (a create or join) is not taken for one inside the old room.
          bus.send(conn.remote.owner, { k: "frame", link: conn.remote.link, text });
          bus.send(conn.remote.owner, { k: "close", link: conn.remote.link });
          unlink(conn);
          return;
        }
        if (room) removeSeat(room, conn.id);
        return;
      default:
    }
    if (conn.remote && bus) {
      bus.send(conn.remote.owner, { k: "frame", link: conn.remote.link, text });
      return;
    }
    if (!room) return;
    switch (m.t) {
      case "ev":
        toAll(room, { t: "ev", from: conn.id, event: m.event, payload: m.payload }, conn.id);
        return;
      case "settings":
        if (room.hostId !== conn.id) return;
        // The password travels beside the rules, never inside them: players are not told it.
        if (m.password !== undefined) room.password = m.password ? passwords.hash(m.password) : "";
        room.settings = { ...m.settings, seed: room.seed };
        toAll(room, { t: "ev", from: conn.id, event: "settings", payload: room.settings }, conn.id);
        syncListing(room);
        return;
      case "state": {
        const entry = room.seats.get(conn.id);
        if (!entry) return;
        const next = { ...entry.seat.state, ...m.state } as ServerSeat["state"];
        // `away` belongs to the server; a connected seat is never away.
        delete next.away;
        const wantsSeat = next.role === "player" && entry.seat.state.role !== "player";
        if (
          (next.role !== "player" && next.role !== "spec") ||
          (wantsSeat && playerCount(room) >= SERVER_PLAYER_LIMIT)
        ) {
          next.role = entry.seat.state.role;
        }
        entry.seat = { ...entry.seat, state: next };
        pushRoster(room);
        return;
      }
      case "host":
        if (room.hostId !== conn.id || !room.seats.has(m.newHost) || m.newHost === conn.id) return;
        room.hostId = m.newHost;
        toAll(room, { t: "host", host: m.newHost });
        pushRoster(room);
        return;
      case "kick": {
        const target = room.seats.get(m.target);
        if (room.hostId !== conn.id || !target || m.target === conn.id) return;
        target.conn?.send({ t: "kicked" });
        removeSeat(room, m.target);
        return;
      }
      default:
    }
  }

  /**
   * Opens a connection. A page of this process starts ungreeted and proves its identity with a
   * `hello`; a page of another process (`preset`) was greeted there and is known by its id.
   */
  function open(
    send: (text: string) => void,
    onClosed: (() => void) | undefined,
    preset?: Preset,
  ): OpenedConnection {
    const conn: Connection = {
      id: preset?.id ?? "",
      name: preset?.name ?? "",
      greeted: preset !== undefined,
      open: true,
      room: null,
      lastListAt: null,
      busy: false,
      backlog: [],
      remote: null,
      awaiting: null,
      onLeft: preset?.onLeft ?? null,
      send: (message) => {
        if (conn.open) send(JSON.stringify(message));
      },
      sendRaw: (text) => {
        if (conn.open) send(text);
      },
      end: () => {
        if (!conn.open) return;
        if (conn.remote && bus) {
          bus.send(conn.remote.owner, { k: "close", link: conn.remote.link });
          unlink(conn);
        }
        loseConnection(conn);
        conn.open = false;
        conn.backlog.length = 0;
        answered(conn);
        if (conn.id && byId.get(conn.id) === conn) byId.delete(conn.id);
        onClosed?.();
      },
    };
    if (preset) {
      byId.get(preset.id)?.end();
      byId.set(preset.id, conn);
    }
    /** Handles the frames that waited for the backplane, in the order they arrived. */
    const drain = (): void => {
      conn.busy = false;
      while (conn.open && !conn.busy) {
        const next = conn.backlog.shift();
        if (next === undefined) return;
        handle(next);
      }
    };
    function handle(text: string): void {
      const m = parseClientMessage(text);
      if (!m) return conn.end();
      if (!conn.greeted) {
        if (m.t !== "hello") return conn.end();
        if (checkPeerVersion(m.v) !== "ok") {
          conn.send({ t: "refused", reason: "version", v: PROTOCOL_VERSION });
          return conn.end();
        }
        // The id is public; the key is what proves it is this page's. Without that proof a
        // page could take another player's seat, or throw the player out of the room.
        if (!keyMatchesId(m.key, m.id)) {
          conn.send({ t: "refused", reason: "identity" });
          return conn.end();
        }
        byId.get(m.id)?.end();
        conn.id = m.id;
        conn.name = m.name;
        conn.greeted = true;
        byId.set(conn.id, conn);
        // One live connection per player id, in every process.
        bus?.broadcast({ k: "evict", id: m.id });
        conn.send({ t: "welcome", v: PROTOCOL_VERSION, grace: Math.round(graceMs / 1000) });
        return;
      }
      const pending = onMessage(conn, m, text);
      if (isPromise(pending)) {
        conn.busy = true;
        void pending.then(drain);
      }
    }
    return {
      receive(text) {
        if (!conn.open) return;
        if (!conn.busy) return handle(text);
        // A page that keeps sending while the directory is slow is cut off, not queued for ever.
        if (conn.backlog.length >= MAX_BACKLOG) return conn.end();
        conn.backlog.push(text);
      },
      close: () => conn.end(),
      inRoom: () => conn.room !== null,
    };
  }

  /** What another process says to this one. */
  function onBusMessage(from: string, message: BusMessage): void {
    if (!bus) return;
    switch (message.k) {
      case "open": {
        const key = `${from}|${message.link}`;
        const joinFrame = parseClientMessage(message.frame);
        if (joinFrame?.t !== "join") return void bus.send(from, { k: "left", link: message.link });
        const record = {
          link: null as unknown as OpenedConnection,
          quiet: false,
          from,
          remoteLink: message.link,
        };
        record.link = open(
          (text) => bus.send(from, { k: "back", link: message.link, text }),
          () => {
            attached.delete(key);
            // The owner ending the connection ends the page's too, unless the front asked for it.
            if (!record.quiet) bus.send(from, { k: "drop", link: message.link });
          },
          {
            id: message.id,
            name: message.name,
            onLeft: () => bus.send(from, { k: "left", link: message.link }),
          },
        );
        attached.set(key, record);
        record.link.receive(message.frame);
        // Refused (wrong password, no such room, full): the page has no seat, so no link either.
        if (!record.link.inRoom()) {
          record.quiet = true;
          record.link.close();
          attached.delete(key);
          bus.send(from, { k: "left", link: message.link });
          return;
        }
        bus.send(from, { k: "seated", link: message.link });
        return;
      }
      case "frame": {
        const record = attached.get(`${from}|${message.link}`);
        // A frame for a link this process does not know (it restarted, or lost its messages):
        // the front is told, and ends the page's connection so the page reconnects.
        if (!record) return void bus.send(from, { k: "drop", link: message.link });
        record.link.receive(message.text);
        return;
      }
      case "close": {
        const key = `${from}|${message.link}`;
        const record = attached.get(key);
        if (!record) return;
        record.quiet = true;
        attached.delete(key);
        record.link.close();
        return;
      }
      case "back": {
        const conn = links.get(message.link);
        if (!conn || conn.remote?.owner !== from) {
          bus.send(from, { k: "close", link: message.link });
          return;
        }
        conn.sendRaw(message.text);
        return;
      }
      case "seated": {
        const conn = links.get(message.link);
        if (conn && conn.remote?.owner === from) answered(conn);
        return;
      }
      case "left": {
        const conn = links.get(message.link);
        if (conn && conn.remote?.owner === from) unlink(conn);
        return;
      }
      case "drop": {
        const conn = links.get(message.link);
        if (!conn || conn.remote?.owner !== from) return;
        unlink(conn);
        conn.end();
        return;
      }
      case "evict":
        byId.get(message.id)?.end();
        return;
      case "release": {
        const room = heldIn.get(message.id);
        if (room && room.code !== message.except) removeSeat(room, message.id);
        return;
      }
      default:
    }
  }

  bus?.onMessage(onBusMessage);
  failover?.onLost(abandonRoom);
  // Messages may have been lost: every connection that depends on the bus ends, and its page
  // reconnects and joins again, so nothing stays linked to a room that no longer answers.
  bus?.onReset(() => {
    // `end` tells each owner to close its side, which reaches it when the bus works again.
    for (const conn of [...links.values()]) conn.end();
    for (const record of [...attached.values()]) {
      record.quiet = true;
      record.link.close();
    }
    attached.clear();
  });

  return {
    connect(send, onClosed) {
      const { receive, close } = open(send, onClosed);
      return { receive, close };
    },
    roomCount: () => rooms.size,
    roomStats,
    publicRooms,
    seatsOf: (code) => {
      const room = rooms.get(code);
      return room ? rosterOf(room) : null;
    },
    links: () => ({ remote: links.size, attached: attached.size }),
    endAttached() {
      if (!bus) return;
      for (const record of [...attached.values()]) {
        record.quiet = true;
        bus.send(record.from, { k: "drop", link: record.remoteLink });
        record.link.close();
      }
      attached.clear();
    },
    sweep,
    failoverStats: () => ({ ...stats }),
  };
}
