import { escapeHtml } from "../core/escape";
import { t, tPlain, type MessageKey } from "../i18n";

/**
 * The words of the LAN screens that code writes while the page runs: the status line, the six help
 * steps, the list of connected players, the camera prompt. `net/lan.ts` is not type-checked, so the
 * keys are named here, where a wrong one fails the build. The marked texts of the LAN screen's
 * template follow a language change by themselves (`applyStatic`); the ones in this file are written
 * again by the listener in `net/lan.ts`.
 */

/** The key of the screen title in LAN mode, and in Online mode after LAN mode was left. */
export const LAN_TITLE_KEY: MessageKey = "multiplayer.lan";
/** The string-table key of the online screen's title. */
export const ONLINE_TITLE_KEY: MessageKey = "online.screenTitle";

/** What the status line under STATUS can say. */
export type LanStatusId =
  | "waiting"
  | "scanHostCode"
  | "creatingRoom"
  | "creatingOffer"
  | "connectionFailed"
  | "waitingAnswer"
  | "offerFailed"
  | "offerFirst"
  | "badAnswerFormat"
  | "connectingChannel"
  | "badAnswerCode"
  | "generatingAnswer"
  | "sendAnswer"
  | "creatingAnswer"
  | "badHostCode"
  | "playerConnected"
  | "waitingHost"
  | "otherVersion"
  | "playerJoined"
  | "qrMissing"
  | "emptyCode"
  | "openFirst";

const STATUS_KEYS: Record<LanStatusId, MessageKey> = {
  waiting: "lanStatus.waiting",
  scanHostCode: "lanStatus.scanHostCode",
  creatingRoom: "lanStatus.creatingRoom",
  creatingOffer: "lanStatus.creatingOffer",
  connectionFailed: "lanStatus.connectionFailed",
  waitingAnswer: "lanStatus.waitingAnswer",
  offerFailed: "lanStatus.offerFailed",
  offerFirst: "lanStatus.offerFirst",
  badAnswerFormat: "lanStatus.badAnswerFormat",
  connectingChannel: "lanStatus.connectingChannel",
  badAnswerCode: "lanStatus.badAnswerCode",
  generatingAnswer: "lanStatus.generatingAnswer",
  sendAnswer: "lanStatus.sendAnswer",
  creatingAnswer: "lanStatus.creatingAnswer",
  badHostCode: "lanStatus.badHostCode",
  playerConnected: "lanStatus.playerConnected",
  waitingHost: "lanStatus.waitingHost",
  otherVersion: "lanStatus.otherVersion",
  playerJoined: "lanStatus.playerJoined",
  qrMissing: "lanStatus.qrMissing",
  emptyCode: "lanStatus.emptyCode",
  openFirst: "lanStatus.openFirst",
};

/**
 * The status line as plain text. `detail` is the browser's own error text for `badAnswerCode` (it is
 * not ours to translate); without one the line says the error is unknown.
 */
export function lanStatusText(id: LanStatusId, detail?: string): string {
  if (id === "badAnswerCode") {
    return tPlain("lanStatus.badAnswerCode", {
      reason: detail || tPlain("lanStatus.unknownError"),
    });
  }
  if (id === "playerJoined")
    return tPlain("lanStatus.playerJoined", { add: tPlain("lan.addPlayer") });
  return tPlain(STATUS_KEYS[id]);
}

/** Writes `key` into `element` and marks it, so a language change writes it again. */
export function setMarkedText(element: Element, key: MessageKey): void {
  element.setAttribute("data-i18n", key);
  element.textContent = tPlain(key);
}

/** The text that says no player is connected yet (HTML). */
export function lanNoPlayersHtml(): string {
  return `<span style="color:var(--mut);font-size:11px">${t("lan.noPlayers")}</span>`;
}

const HELP_STEPS: readonly (readonly [MessageKey, MessageKey])[] = [
  ["lan.step1Title", "lan.step1Body"],
  ["lan.step2Title", "lan.step2Body"],
  ["lan.step3Title", "lan.step3Body"],
  ["lan.step4Title", "lan.step4Body"],
  ["lan.step5Title", "lan.step5Body"],
  ["lan.step6Title", "lan.step6Body"],
];

/**
 * The six steps of HOW TO CONNECT (HTML). The names of the buttons a step mentions are the texts of
 * those buttons, so a step and its button can never say different things.
 */
export function lanHelpHtml(): string {
  const names = {
    create: tPlain("online.createRoom"),
    join: tPlain("online.joinRoom"),
    connect: tPlain("lan.connectAnswer"),
    lobby: tPlain("lan.goLobby"),
    start: tPlain("versus.startMatch"),
  };
  return HELP_STEPS.map(
    ([title, body], i) =>
      `<p style="margin:0 0 ${i === HELP_STEPS.length - 1 ? 4 : 10}px"><b style="color:var(--acchi,#7c8cc7)">${t(title)}</b><br>${t(body, names)}</p>`,
  ).join("\n");
}

/** One player of the list of connected players. */
export interface LanPlayerRow {
  readonly id: string;
  readonly username?: string;
}

/** The list of connected players (HTML; names are escaped), or the note that there are none yet. */
export function lanPlayersListHtml(
  players: readonly LanPlayerRow[],
  myId: string,
  hostId: string,
  colors: readonly string[],
): string {
  if (players.length === 0) return lanNoPlayersHtml();
  const you = t("online.you");
  const hostChip = t("online.hostChip");
  const fallback = tPlain("online.defaultName");
  return players
    .map((p, i) => {
      const c = colors[i % colors.length];
      const me = p.id === myId;
      const host = p.id === hostId;
      return (
        `<div class="bindrow" style="padding:10px 14px;margin-bottom:8px;border:1px solid var(--line);border-radius:10px;background:var(--chip-bg);border-left:3px solid ${c}">` +
        '<span class="bl" style="display:flex;align-items:center;flex-wrap:wrap;gap:4px;min-width:0">' +
        `<span style="color:${c};font-weight:700;letter-spacing:.06em;text-shadow:0 0 10px ${c}55;">${escapeHtml(p.username || fallback)}</span>` +
        (me
          ? `<span style="color:var(--mut2);font-weight:500;margin-left:6px;font-size:10px;letter-spacing:.12em">${you}</span>`
          : "") +
        (host
          ? `<span class="bchip" style="color:var(--gold);border-color:rgba(255,210,63,.5);padding:2px 8px;font-size:10px;letter-spacing:.1em;line-height:1;margin-left:6px">${hostChip}</span>`
          : "") +
        '</span><span class="bchips"></span></div>'
      );
    })
    .join("");
}

/** The prompt above the camera picture (HTML, marked so a language change writes it again). */
export function lanCameraPromptHtml(): string {
  return `<div data-i18n="lan.cameraPrompt" style="color:#fff;font:600 15px/1.4 'Chakra Petch',sans-serif;letter-spacing:.08em;text-align:center">${t("lan.cameraPrompt")}</div>`;
}

/** The window that asks before a LAN room is left (HTML). */
export function lanLeaveConfirmHtml(): string {
  return t("lan.confirmLeave");
}

/** The alert when the QR libraries did not load (HTML). */
export function lanLibsMissingHtml(): string {
  return t("lan.libsMissing");
}

/** The alert when the camera cannot be opened (HTML). */
export function lanCameraUnavailableHtml(): string {
  return t("lan.cameraUnavailable", { file: tPlain("lan.readFile") });
}

/** The alerts of reading a picture of a QR code (HTML). */
export function lanNoQrHtml(): string {
  return t("lan.noQrInImage");
}

/** Says that no code could be read from the chosen picture. */
export function lanImageUnreadableHtml(): string {
  return t("lan.imageUnreadable");
}

/** The words drawn on the QR canvas when the code is too long for a QR (plain text, drawn on a canvas). */
export function lanQrTooLargeText(): string {
  return tPlain("lan.qrTooLarge");
}

/** The title of the share sheet that opens for the QR picture (plain text). */
export function lanShareTitle(): string {
  return tPlain("lan.shareTitle");
}

/** The tooltip on the room code of a LAN host's lobby (plain text). */
export function lanAddPlayersTip(): string {
  return tPlain("lan.addPlayersTip");
}
