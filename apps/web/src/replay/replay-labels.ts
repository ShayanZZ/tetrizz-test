import { escapeHtml } from "../core/escape";
import { t, tPlain, type MessageKey } from "../i18n";

/**
 * The words of the replay screens: the title of a saved replay, the list's cards and empty note,
 * the confirm windows (list full, delete, rename) and the messages about a file. Written when they
 * appear; a language can only be changed in Options. What a replay stores (`meta.modeName`, a
 * name the player typed) never depends on the language.
 */

/** What a saved replay says about its game. Every field can be missing in an old or foreign file. */
export interface ReplayMeta {
  multi?: number;
  online?: number;
  players?: number;
  mode?: string;
  submode?: string;
  modeName?: string;
  stations?: ReadonlyArray<{ bot?: number }>;
}

const SINGLE_MODE_KEYS: Readonly<Record<string, MessageKey>> = {
  endless: "common.endless",
  ultra: "common.ultra",
  sprint: "common.sprint",
  wide: "common.fourWide",
  practice: "modes.practice",
};

const MULTI_MODE_KEYS: Readonly<Record<string, MessageKey>> = {
  battle: "replay.modeBattle",
  wide: "common.fourWide",
  endless: "common.endless",
  ultra: "common.ultra",
  sprint: "common.sprint",
};

/**
 * The name of a replay's game mode in the current language. A mode the page knows is named by its
 * id, so an old replay changes language with the page; an id it does not know keeps the English
 * name stored with the replay.
 */
export function replayModeName(meta: ReplayMeta, multi: boolean): string {
  const id = multi ? meta.submode : meta.mode;
  const keys = multi ? MULTI_MODE_KEYS : SINGLE_MODE_KEYS;
  if (id && Object.hasOwn(keys, id)) return tPlain(keys[id] as MessageKey);
  if (meta.modeName) return meta.modeName;
  return multi ? tPlain("replay.modeBattle") : String(meta.mode || "").toUpperCase();
}

/** The title of a saved replay as plain text (callers escape it for HTML): `SINGLE · SPRINT`. */
export function replayTitleText(meta?: ReplayMeta | null): string {
  const m = meta || {};
  if (!m.multi) return tPlain("replay.titleSingle", { mode: replayModeName(m, false) });
  const common = {
    where: tPlain(m.online ? "replay.online" : "replay.local"),
    mode: replayModeName(m, true),
    players: m.players || 2,
  };
  const bots = (m.stations || []).filter((s) => s.bot).length;
  return bots
    ? tPlain("replay.titleMultiBots", { ...common, bots })
    : tPlain("replay.titleMulti", common);
}

/** `3 ROUNDS`, as plain text. */
export function replayRoundsText(count: number): string {
  return tPlain("replay.rounds", { n: count });
}

/** The note that stands in for an empty list; it names the result screen's button. */
export function replayEmptyHtml(): string {
  return t("replay.empty", { button: tPlain("over.saveReplay") });
}

/** The question asked when the list is full; the oldest replay's name is escaped. */
export function replayListFullHtml(max: number, oldestName: string): string {
  return t("replay.listFull", { max: String(max), name: oldestName });
}

/** The label of the PLAY button on a card, as HTML. */
export function replayPlayHtml(): string {
  return t("replay.play");
}

const TIP_KEYS: Readonly<Record<"rename" | "download" | "delete", MessageKey>> = {
  rename: "replay.rename",
  download: "replay.download",
  delete: "replay.delete",
};

/** The tooltip of a card's icon buttons, escaped for a quoted attribute. */
export function replayTipAttr(button: keyof typeof TIP_KEYS): string {
  return escapeHtml(tPlain(TIP_KEYS[button]));
}

/** The label of the result screen's save button before and after it is used. */
export function replaySaveReplayLabel(saved: boolean): string {
  return tPlain(saved ? "over.replaySaved" : "over.saveReplay");
}

/** The OK button of the list-full and rename windows. */
export function replaySaveOkLabel(): string {
  return tPlain("replay.save");
}

/** The cancel button's text when a replay that was opened from a file may be watched unsaved. */
export function replayWatchOnlyLabel(): string {
  return tPlain("replay.watchOnly");
}

/** The OK button of the window that asks before a saved replay is deleted. */
export function replayDeleteOkLabel(): string {
  return tPlain("common.delete");
}

/** The question asked before a saved replay is deleted, as HTML. */
export function replayDeleteConfirmHtml(): string {
  return t("replay.deleteConfirm");
}

/** The line above the name box of the rename window, as HTML. */
export function replayRenamePromptHtml(): string {
  return t("replay.renamePrompt");
}

/** The accessible name of the rename box, escaped for a quoted attribute. */
export function replayNameLabelAttr(): string {
  return escapeHtml(tPlain("replay.nameLabel"));
}

/** The toast shown when the browser had no room and the oldest replay was dropped. */
export function replayStorageFullText(): string {
  return tPlain("replay.storageFull");
}

const PROBLEM_KEYS = {
  exportFailed: "replay.exportFailed",
  noDecompress: "replay.noDecompress",
  invalidFile: "replay.invalidFile",
  parseFailed: "replay.parseFailed",
} as const satisfies Record<string, MessageKey>;

/** The ways a replay file can fail; each has its own message. */
export type ReplayFileProblem = keyof typeof PROBLEM_KEYS;

/** The message for a file that could not be written, opened or read, as HTML. */
export function replayProblemHtml(problem: ReplayFileProblem): string {
  return t(PROBLEM_KEYS[problem]);
}
