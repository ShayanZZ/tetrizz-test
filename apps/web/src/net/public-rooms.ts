/**
 * The list of public rooms on the Online screen: what each row says, and the watcher that keeps the
 * list fresh while the screen is open. Both are plain code with everything outside passed in, so
 * they are tested without a page. The page's side (finding the elements, asking the server, the
 * clicks) is `boot/36-public-rooms.ts`.
 */
import { SERVER_PLAYER_LIMIT, type ListRoomsResult, type PublicRoomInfo } from "@tetrizz/protocol";
import { escapeHtml } from "../core/escape";

/** How often an open Online screen asks for the list. */
export const ROOM_LIST_REFRESH_MS = 5000;
/** How soon after a failed ask the next one is made. */
export const ROOM_LIST_RETRY_MS = 15_000;
/** How often the watcher looks at whether the screen is open. */
export const ROOM_LIST_WATCH_MS = 1000;

export type RoomListState =
  { kind: "loading" } | { kind: "ok"; rooms: PublicRoomInfo[]; total: number } | { kind: "failed" };

/** What a rule's mode name reads as on a row (`battle` becomes `BATTLE`). */
export function modeLabel(mode: string): string {
  return mode
    .replace(/[^a-z0-9]+/gi, " ")
    .trim()
    .toUpperCase();
}

const LOCK_ICON =
  '<svg class="pr-lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-label="Password needed" role="img"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';

function rowHtml(room: PublicRoomInfo): string {
  const full = room.players >= SERVER_PLAYER_LIMIT;
  const details = [
    room.host ? escapeHtml(room.host) : "",
    room.mode ? escapeHtml(modeLabel(room.mode)) : "",
    room.spectators > 0 ? `${room.spectators} WATCHING` : "",
  ].filter(Boolean);
  const code = escapeHtml(room.code);
  return (
    '<div class="pr-row">' +
    `<div class="pr-main"><span class="pr-code">${code}</span>` +
    `<span class="pr-sub">${details.join(" · ")}</span></div>` +
    `<span class="pr-seats" title="Players seated">${room.players}/${SERVER_PLAYER_LIMIT}</span>` +
    (room.locked ? LOCK_ICON : "") +
    `<button class="copy-btn pr-join" type="button" data-pubjoin="${code}">${full ? "WATCH" : "JOIN"}</button>` +
    "</div>"
  );
}

/** The count beside the title and the rows under it, for one state of the list. */
export function renderRoomList(state: RoomListState): { count: string; html: string } {
  if (state.kind === "loading") return { count: "", html: '<div class="pr-empty">LOADING…</div>' };
  if (state.kind === "failed") {
    return {
      count: "",
      html: '<div class="pr-empty">Could not load the room list. Trying again soon.</div>',
    };
  }
  if (!state.rooms.length) {
    return {
      count: "NONE OPEN",
      html: '<div class="pr-empty">No public rooms right now. Create one and set it to PUBLIC.</div>',
    };
  }
  const more = state.total - state.rooms.length;
  return {
    count: `${state.total} OPEN`,
    html:
      state.rooms.map(rowHtml).join("") +
      (more > 0 ? `<div class="pr-empty">+ ${more} more not shown</div>` : ""),
  };
}

export interface RoomListWatcherDeps {
  /** Whether the list is on screen and worth keeping fresh right now. */
  active(): boolean;
  /** Asks for the list. Never rejects. */
  load(): Promise<ListRoomsResult>;
  show(state: RoomListState): void;
  /** The list stopped being worth keeping: let go of the connection if nothing else needs it. */
  release(): void;
  now(): number;
}

export interface RoomListWatcher {
  /** Looks at the screen; asks for the list when it is due. Called on a timer. */
  tick(): Promise<void>;
  /** Asks now (a join was refused, the player pressed refresh), unless an ask is already out. */
  refresh(): Promise<void>;
}

/**
 * Keeps the list fresh while it is on screen: an ask as soon as the screen opens, then every
 * `ROOM_LIST_REFRESH_MS`; after a failed ask the wait is `ROOM_LIST_RETRY_MS`. A server that says
 * it was asked too soon is not a failure: the rows stay and the next tick asks again.
 */
export function createRoomListWatcher(deps: RoomListWatcherDeps): RoomListWatcher {
  let wasActive = false;
  let loading = false;
  let nextAt = 0;
  let shown: RoomListState = { kind: "loading" };

  async function ask(): Promise<void> {
    loading = true;
    try {
      const result = await deps.load();
      if (result.ok) {
        shown = { kind: "ok", rooms: result.rooms, total: result.total };
        nextAt = deps.now() + ROOM_LIST_REFRESH_MS;
      } else if (result.reason === "busy") {
        nextAt = deps.now() + ROOM_LIST_WATCH_MS;
        return;
      } else {
        shown = { kind: "failed" };
        nextAt = deps.now() + ROOM_LIST_RETRY_MS;
      }
      deps.show(shown);
    } finally {
      loading = false;
    }
  }

  return {
    async tick() {
      if (!deps.active()) {
        if (wasActive) {
          wasActive = false;
          deps.release();
        }
        return;
      }
      if (!wasActive) {
        wasActive = true;
        // Whatever an earlier visit showed is old: start from "loading" and ask at once.
        shown = { kind: "loading" };
        nextAt = 0;
        deps.show(shown);
      }
      if (!loading && deps.now() >= nextAt) await ask();
    },
    async refresh() {
      if (!loading && wasActive) await ask();
    },
  };
}
