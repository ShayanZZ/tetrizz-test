import { escapeHtml } from "../core/escape";
import { t, tPlain, type MessageKey } from "../i18n";

/**
 * The words of the Online screens that code writes while the page runs: the two toggles of the
 * create-room form, the banner a player's seat shows when they leave, the confirm windows of the
 * room list. Written when they appear; the toggles are written again at a language change
 * (`boot/34-online-sync.ts`).
 */

/** How a new room is listed: `public` in the server's list of public rooms, `private` otherwise. */
export type RoomVisibility = "public" | "private";

/** The text on the visibility toggle. */
export function visibilityText(visibility: RoomVisibility): string {
  return tPlain(visibility === "public" ? "online.visPublic" : "online.visPrivate");
}

/** The note under the visibility toggle. */
export function visibilityNoteText(visibility: RoomVisibility): string {
  return tPlain(visibility === "public" ? "online.visPublicNote" : "online.visPrivateNote");
}

/** The name shown for a player who has none, and the placeholder of the name field. */
export function defaultPlayerName(): string {
  return tPlain("online.defaultName");
}

/** The name of a host who has gone and whose seat has no name. */
export function hostFallbackName(): string {
  return tPlain("online.hostName");
}

/** The banner on a station whose player left; a seat with no name just says LEFT. */
export function leftBannerText(name?: string): string {
  return name ? tPlain("online.playerLeft", { name }) : tPlain("online.left");
}

/** The banner on a station whose player was kicked out. */
export function kickedBannerText(): string {
  return tPlain("online.kicked");
}

/** The question asked before a host's role is handed over (HTML: the name is escaped). */
export function transferConfirmHtml(name: string): string {
  return t("online.confirmTransfer", { name });
}

/** The question asked before a player is kicked (HTML: the name is escaped). */
export function kickConfirmHtml(name: string): string {
  return t("online.confirmKick", { name });
}

/** The room code as it shows in the reconnect panel and in its messages (raw HTML: the code is escaped here). */
function roomChipHtml(room: string): string {
  return `<b style="color:var(--acchi);letter-spacing:.2em">${escapeHtml(room)}</b>`;
}

/** A text for a quoted HTML attribute (a tooltip, an accessible name, a placeholder). */
function attrText(key: MessageKey): string {
  return escapeHtml(tPlain(key));
}

/** The reasons a player is put out of a room without asking, and the message each one shows. */
export type ForcedLeaveReason = "closed" | "kicked" | "expired" | "hostClosed" | "lost";

const FORCED_LEAVE_KEYS: Record<ForcedLeaveReason, MessageKey> = {
  closed: "online.forcedClosed",
  kicked: "online.forcedKicked",
  expired: "online.forcedExpired",
  hostClosed: "online.forcedHostClosed",
  lost: "online.forcedLost",
};

/** The message of the window that opens after a player was put out of a room (HTML). */
export function forcedLeaveText(reason: ForcedLeaveReason): string {
  return t(FORCED_LEAVE_KEYS[reason]);
}

/** The note when a host's role comes to this player. */
export function nowHostText(): string {
  return tPlain("online.nowHost");
}

/** The password window of a room that asks for one; `wrong` adds the red header of a failed try (HTML). */
export function joinPasswordPromptHtml(room: string, wrong: boolean): string {
  return (
    (wrong ? `<b style="color:#f5546b">${t("online.wrongPassword")}</b><br>` : "") +
    t("online.roomProtected", { room }) +
    `<br><input id="cfPwd" aria-label="${attrText("online.passwordAria")}" type="password" maxlength="16" class="tp-name" style="margin-top:10px;text-align:center;letter-spacing:2px" placeholder="${attrText("online.password")}">`
  );
}

/** The window in which a host sets or clears the room password; `current` fills the field (HTML). */
export function changePasswordPromptHtml(current: string): string {
  return (
    t("online.changePasswordPrompt") +
    `<br><input id="cfNewPwd" aria-label="${attrText("online.newPasswordAria")}" type="text" maxlength="16" class="tp-name" style="margin-top:10px;text-align:center;letter-spacing:2px" placeholder="${attrText("online.password")}" value="${escapeHtml(current)}">`
  );
}

/** The window of a wrong password typed for a room that keeps its password hash on the page (HTML). */
export function wrongPasswordForHtml(room: string): string {
  return t("online.wrongPasswordFor", { room });
}

/** The window of a room that runs another version of the page (HTML). */
export function versionMismatchHtml(room: string): string {
  return t("online.versionMismatch", { room });
}

/** The window of a join that ended for a reason the page has no words for (HTML). */
export function couldNotJoinHtml(room: string): string {
  return t("online.couldNotJoin", { room });
}

/** The line that names the room above the text of the reconnect panel (HTML). */
export function reconnectRoomPrefixHtml(room: string): string {
  return t("online.rcRoomPrefix", { room: roomChipHtml(room) });
}

/** The texts the reconnect panel shows, by what happened (HTML: they go into `innerHTML`). */
export type ReconnectSub =
  "restoring" | "tryingAgain" | "waitingState" | "connectionLost" | "tryingRelay";

const RECONNECT_SUB_KEYS: Record<ReconnectSub, MessageKey> = {
  restoring: "online.rcRestoring",
  tryingAgain: "online.rcTryingAgain",
  waitingState: "online.rcWaitingState",
  connectionLost: "online.rcConnectionLost",
  tryingRelay: "online.rcTryingRelay",
};

/** The second line of the reconnect panel. */
export function reconnectSubHtml(sub: ReconnectSub): string {
  return t(RECONNECT_SUB_KEYS[sub]);
}

/** Texts of the reconnect panel that name the room (HTML). */
export function reconnectNotFoundHtml(room: string): string {
  return t("online.rcNotFound", { room: roomChipHtml(room) });
}

/** Says that the room to return to has a password. */
export function reconnectProtectedHtml(room: string): string {
  return t("online.rcProtected", { room: roomChipHtml(room) });
}

/** Says that the room could not be reached. */
export function reconnectCouldNotReachHtml(room: string): string {
  return t("online.rcCouldNotReach", { room: roomChipHtml(room) });
}

/** The question a host answers before starting while players are not ready; `names` are escaped (HTML). */
export function allReadyHtml(names: readonly string[]): string {
  return t("online.allReady", { names: names.join(", ") });
}

/** The box that tells a spectator or a late joiner that a match is running (HTML). */
export function matchInProgressHtml(): string {
  return (
    '<div style="display:flex;flex-direction:column;align-items:center;gap:10px">' +
    `<div style="color:var(--gold);font:700 15px/1.3 'Chakra Petch',sans-serif;letter-spacing:.12em;text-shadow:0 0 12px rgba(255,210,63,.4)">${t("online.matchInProgress")}</div>` +
    `<div style="color:var(--mut2);font:500 12px/1.5 'IBM Plex Mono',monospace;text-align:center">${t("online.matchInProgressNote")}</div>` +
    `<button class="menu-btn primary" id="btnWatchNow" type="button" style="width:auto;padding:12px 28px;font-size:13px;margin-top:4px">${t("online.watchMatch")}</button>` +
    "</div>"
  );
}

/** The two headings of the room's player lists (HTML). */
export function playersHeadingHtml(count: number, max: number): string {
  return t("online.playersHeading", { n: String(count), max: String(max) });
}

/** The heading of the spectator list, with its count. */
export function spectatorsHeadingHtml(count: number): string {
  return t("online.spectatorsHeading", { n: String(count) });
}

/** The words a row of the room's player lists uses (HTML; the tips are for quoted attributes). */
export function playerRowLabels() {
  return {
    you: t("online.you"),
    hostChip: t("online.hostChip"),
    inGame: t("online.inGame"),
    ready: t("online.ready"),
    readyOn: t("online.readyOn"),
    notReady: t("online.notReady"),
    transferTip: attrText("online.transferTip"),
    kickTip: attrText("online.kickTip"),
    reconnectingTip: attrText("online.reconnectingTip"),
    disconnectedTip: attrText("online.disconnectedTip"),
    noSpectators: t("online.noSpectators"),
  };
}

/** The window of a host who tries to start with fewer than two players (HTML). */
export function needTwoHtml(): string {
  return t("online.needTwo");
}
