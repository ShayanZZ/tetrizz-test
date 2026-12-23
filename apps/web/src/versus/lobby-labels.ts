import { escapeHtml } from "../core/escape";
import { t, tPlain, type MessageKey } from "../i18n";

/**
 * The words of the versus setup screen (the player cards, the bot rows, the target strategy) and of
 * the extra arenas of a four-player match. Written when the screen is drawn or the match is
 * built; a language can only be changed in Options.
 */

/** What a player card can be set to. These ids are stored; the text is looked up when shown. */
export type SlotType = "user" | "bot" | "off";

const SLOT_TYPE_KEYS: Record<SlotType, MessageKey> = {
  user: "vsLobby.typeUser",
  bot: "vsLobby.typeBot",
  off: "vsLobby.typeOff",
};

/** The text of one of the three type buttons of a player card. */
export function slotTypeText(type: SlotType): string {
  return tPlain(SLOT_TYPE_KEYS[type]);
}

/** The big name on a player card: a bot is CPU, an unused slot EMPTY, anything else HUMAN. */
export function slotNameText(type: string): string {
  if (type === "bot") return tPlain("vsLobby.nameCpu");
  if (type === "off") return tPlain("vsLobby.nameEmpty");
  return tPlain("vsLobby.nameHuman");
}

/** The controller buttons a card offers besides gamepads (`GP1` and so on are names, not words). */
export type DeviceId = "key" | "mouse";

const DEVICE_KEYS: Record<DeviceId, MessageKey> = {
  key: "vsLobby.keyboard",
  mouse: "vsLobby.mouse",
};

/** The translated name of an input device. */
export function deviceLabelText(id: DeviceId): string {
  return tPlain(DEVICE_KEYS[id]);
}

/** The two switches a phone's card offers next to the gamepads. */
export function touchSwitchText(which: "touch" | "swipe"): string {
  return tPlain(which === "touch" ? "vsLobby.touch" : "vsLobby.swipe");
}

/** What a card shows in place of controller buttons. The two errors and the bot line are HTML. */
export type DeviceNote = "none" | "noFree" | "cpu";

const DEVICE_NOTE_KEYS: Record<DeviceNote, MessageKey> = {
  none: "vsLobby.noController",
  noFree: "vsLobby.noFreeController",
  cpu: "vsLobby.cpuControlled",
};

/** The message that fills a card's controller area, as HTML (the two errors hold a line break). */
export function deviceNoteHtml(note: DeviceNote): string {
  return t(DEVICE_NOTE_KEYS[note]);
}

const TARGET_KEYS: Readonly<Record<string, MessageKey>> = {
  random: "target.random",
  attacker: "target.attacker",
  least: "target.least",
  most: "target.most",
  lowest: "target.lowest",
};

/** The text of the target strategy choice. A choice the page does not know reads as RANDOM. */
export function targetLabelText(target: string): string {
  const key = Object.hasOwn(TARGET_KEYS, target) ? TARGET_KEYS[target] : undefined;
  return tPlain(key ?? "target.random");
}

/** The words of one bot's rows in the bot settings list. `reset` is ready for an attribute. */
export interface BotRowLabels {
  title: string;
  level: string;
  autoPps: string;
  botPps: string;
  reset: string;
}

/** The escaped texts of one bot’s row in the lobby. */
export function botRowLabels(slot: number): BotRowLabels {
  return {
    title: escapeHtml(tPlain("vsLobby.cpuTitle", { n: String(slot + 1) })),
    level: escapeHtml(tPlain("vsLobby.botLevel")),
    autoPps: escapeHtml(tPlain("vsLobby.botAutoPps")),
    botPps: escapeHtml(tPlain("vsLobby.botPps")),
    reset: escapeHtml(tPlain("common.resetTip")),
  };
}

/** The value a bot's PPS stepper shows when the bot picks its own pace. */
export function autoValueText(): string {
  return tPlain("common.auto");
}

/** The names a screen reader reads for one extra arena. All are escaped for attributes. */
export interface ArenaNames {
  region: string;
  holdAndScore: string;
  holdPiece: string;
  playfield: string;
  nextPieces: string;
  nextPiece: (index: number) => string;
}

/** `player` is the 0-based station number; the names count from 1. */
export function arenaNames(player: number): ArenaNames {
  const n = String(player + 1);
  const named = (key: MessageKey, extra?: Record<string, string>) =>
    escapeHtml(tPlain(key, { n, ...extra }));
  return {
    region: named("a11y.playerRegion"),
    holdAndScore: named("a11y.playerHoldAndScore"),
    holdPiece: named("a11y.playerHoldPiece"),
    playfield: named("a11y.playerPlayfield"),
    nextPieces: named("a11y.playerNextPieces"),
    nextPiece: (index) => named("a11y.playerNextPiece", { piece: String(index + 1) }),
  };
}

/** The headings and stat labels of an extra arena's template, as plain text (escaped on use). */
export interface ArenaHeadings {
  hold: string;
  score: string;
  next: string;
  ping: string;
  cpuLevel: string;
  b2b: string;
  level: string;
  lines: string;
  time: string;
  pieces: string;
  pps: string;
}

/** The escaped headings of an arena. */
export function arenaHeadings(): ArenaHeadings {
  const h = (key: MessageKey) => escapeHtml(tPlain(key));
  return {
    hold: h("hud.hold"),
    score: h("hud.score"),
    next: h("hud.next"),
    ping: h("hud.ping"),
    cpuLevel: h("hud.cpuLevel"),
    b2b: h("hud.b2b"),
    level: h("stat.level"),
    lines: h("stat.lines"),
    time: h("stat.time"),
    pieces: h("stat.pieces"),
    pps: h("stat.pps"),
  };
}

/** The label above the score on a station's HUD: SCORE, or ATTACK in the garbage modes. */
export function hudScoreLabelText(battle: boolean): string {
  return tPlain(battle ? "stat.attack" : "stat.score");
}

/** The label of the first small stat on a station's HUD: LEVEL, or APM in the garbage modes. */
export function hudLevelLabelText(battle: boolean): string {
  return tPlain(battle ? "stat.apm" : "stat.level");
}

/** The label of the second small stat on a station's HUD. */
export function hudLinesLabelText(): string {
  return tPlain("stat.lines");
}
