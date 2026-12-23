// @ts-nocheck
/**
 * Connects the Online screen to the own server's list of public rooms: shows the PUBLIC / PRIVATE
 * choice for a new room when rooms are made on the server, keeps the Public Rooms list fresh while
 * the screen is open, and joins a room from a row. The row text and the refresh rules are in
 * `net/public-rooms.ts`. Without an own server none of this appears.
 */
import { clock } from "../core/clock";
import { storage } from "../core/storage";
import { createsOnServerFirst, joinOnlineRoom, serverRoomsAvailable } from "../net/online-lobby";
import { onlineSessionState } from "../net/online-session";
import { ROOM_LIST_WATCH_MS, createRoomListWatcher, renderRoomList } from "../net/public-rooms";
import { backendOfKind } from "../net/room-backend";
import { serverSocket } from "../net/transport";
import { onLocaleChange } from "../i18n";
import { visibilityNoteText, visibilityText } from "../net/online-labels";

/** Startup: the public or private choice and the list of public rooms. */

const byId = (id) => document.getElementById(id);

/** Writes the visibility toggle and its note from the toggle's state (the `off` class means private). */
function syncVisibilityTexts() {
  const button = byId("tglOnlineVis");
  const note = byId("onlineVisNote");
  const visibility = button && !button.classList.contains("off") ? "public" : "private";
  if (button) button.textContent = visibilityText(visibility);
  if (note) note.textContent = visibilityNoteText(visibility);
}

onLocaleChange(syncVisibilityTexts);

/** Shows or hides the two pieces of this feature, following the settings in force (they can change after load). */
function syncOnlineScreen() {
  const pick = byId("stepOnlineVis");
  const note = byId("onlineVisNote");
  const box = byId("publicRoomsBox");
  const canPick = createsOnServerFirst();
  if (pick) pick.style.display = canPick ? "" : "none";
  if (note) note.style.display = canPick ? "" : "none";
  if (box) box.style.display = serverRoomsAvailable() ? "" : "none";
}

function showList(state) {
  const { count, html } = renderRoomList(state);
  const countEl = byId("publicRoomsCount");
  const listEl = byId("publicRoomsList");
  if (countEl) countEl.textContent = count;
  if (listEl) listEl.innerHTML = html;
}

const watcher = createRoomListWatcher({
  active: () => {
    const box = byId("publicRoomsBox");
    return (
      !!box &&
      box.offsetParent !== null &&
      !document.hidden &&
      !onlineSessionState.isLanMode &&
      !onlineSessionState.onlineRoomId
    );
  },
  load: () => {
    const backend = backendOfKind("server");
    if (!backend.list) return Promise.resolve({ ok: false, reason: "unavailable" });
    return backend.list({
      myId: onlineSessionState.myPlayerId,
      myName: storage.get("tetris_username") || "PLAYER",
    });
  },
  show: showList,
  // A connection opened only to read the list is closed once the screen is left; a room's own
  // connection (the player is in one) is never touched.
  release: () => {
    if (!onlineSessionState.onlineRoomId) serverSocket().close();
  },
  now: () => clock.wall(),
});

setInterval(() => {
  syncOnlineScreen();
  watcher.tick();
}, ROOM_LIST_WATCH_MS);

document.addEventListener("click", (e) => {
  const t = e.target.closest ? e.target.closest("button") : null;
  if (!t) return;
  if (t.id === "tglOnlineVis") {
    t.classList.toggle("off", !t.classList.contains("off"));
    syncVisibilityTexts();
    return;
  }
  if (t.dataset.pubjoin) {
    const code = t.dataset.pubjoin;
    const input = byId("onlineRoomCodeInput");
    if (input) input.value = code;
    joinOnlineRoom(code).finally(() => watcher.refresh());
  }
});
