/**
 * The settings file: what EXPORT writes and IMPORT reads.
 *
 * Pure logic only. The file holds the raw saved values of an allowlist of settings keys. Boards,
 * replays, scores, practice data, the online player key and the player name are never in it, and
 * anything outside the allowlist in an imported file is dropped, so a file cannot write any other
 * stored value. The loaders the game already has validate and clamp each value after an import.
 */

import type { MessageKey } from "../i18n/locales/en";

/** Marks a file as written by this game. */
export const SETTINGS_FILE_APP = "TetriZZ";

/** Marks the file as a settings file. */
export const SETTINGS_FILE_KIND = "settings";
/** Bump when the file layout changes; an older game refuses a newer file instead of misreading it. */
export const SETTINGS_FILE_VERSION = 1;

/** Largest settings file that is read. */
export const SETTINGS_FILE_MAX_BYTES = 256 * 1024;

/** Longest single value accepted from a file. */
export const SETTINGS_VALUE_MAX_CHARS = 64 * 1024;

/**
 * Groups named to the person when they confirm an import. Order is the display order. `labelKey`
 * is the string-table key of the group's name; the words themselves are not written here.
 */
export const SETTINGS_GROUPS = [
  {
    id: "handling",
    labelKey: "settingsFile.groupHandling",
    keys: ["tetris_das", "tetris_arr", "tetris_sdf", "tetris_handling_presets"],
  },
  { id: "audio", labelKey: "settingsFile.groupAudio", keys: ["tetris_vol", "tetris_muted"] },
  {
    id: "effects",
    labelKey: "settingsFile.groupEffects",
    keys: [
      "tetris_fx",
      "tetris_clearfx",
      "tetris_boardflash",
      "tetris_bg",
      "tetris_grid",
      "tetris_blockshape",
      "tetris_blockstyle",
      "tetris_colortheme",
      "tetris_ghost",
      "tetris_ghostOpacity",
      "tetris_theme",
    ],
  },
  {
    id: "motion",
    labelKey: "settingsFile.groupMotion",
    keys: ["tetris_motion", "tetris_adaptive"],
  },
  { id: "online", labelKey: "settingsFile.groupOnline", keys: ["tetris_online_backend"] },
  {
    id: "controls",
    labelKey: "settingsFile.groupControls",
    keys: ["tetris_bindings", "tetris_mouse", "tetris_mousesteer"],
  },
  {
    id: "touch",
    labelKey: "settingsFile.groupTouch",
    keys: [
      "tetris_touchbtns",
      "tetris_swipe",
      "tetris_swipesens",
      "tetris_gestures",
      "tetris_touch_order",
      "tetris_touch_presets",
    ],
  },
] as const;

/** The storage keys a settings file may carry. */
export const SETTINGS_FILE_KEYS: readonly string[] = SETTINGS_GROUPS.flatMap((g) => g.keys);

/** The contents of an exported settings file. */
export interface SettingsFile {
  app: typeof SETTINGS_FILE_APP;
  kind: typeof SETTINGS_FILE_KIND;
  version: number;
  exported: string;
  settings: Record<string, string>;
}

/** Why a file could not be imported. */
export type SettingsFileError =
  "too-large" | "not-json" | "wrong-file" | "newer-version" | "no-settings";

/** The result of reading a settings file. */
export type ParsedSettingsFile =
  | { ok: true; entries: Record<string, string>; skipped: number; groups: MessageKey[] }
  | { ok: false; error: SettingsFileError };

/** Builds the file from whatever is saved right now. Keys that are not saved are left out. */
export function buildSettingsFile(
  read: (key: string) => string | null,
  now: Date = new Date(),
): SettingsFile {
  const settings: Record<string, string> = {};
  for (const key of SETTINGS_FILE_KEYS) {
    const v = read(key);
    if (typeof v === "string" && v.length <= SETTINGS_VALUE_MAX_CHARS) settings[key] = v;
  }
  return {
    app: SETTINGS_FILE_APP,
    kind: SETTINGS_FILE_KIND,
    version: SETTINGS_FILE_VERSION,
    exported: now.toISOString(),
    settings,
  };
}

/** The name keys of the groups that have at least one value in `entries`, in display order. */
export function groupsPresent(entries: Readonly<Record<string, string>>): MessageKey[] {
  return SETTINGS_GROUPS.filter((g) => g.keys.some((k) => k in entries)).map((g) => g.labelKey);
}

/** Checks a chosen file's text. Never throws; returns the reason when the file cannot be used. */
export function parseSettingsFile(text: string): ParsedSettingsFile {
  if (text.length > SETTINGS_FILE_MAX_BYTES) return { ok: false, error: "too-large" };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "not-json" };
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, error: "wrong-file" };
  }
  const o = data as Record<string, unknown>;
  if (o.app !== SETTINGS_FILE_APP || o.kind !== SETTINGS_FILE_KIND) {
    return { ok: false, error: "wrong-file" };
  }
  if (typeof o.version !== "number" || !Number.isInteger(o.version) || o.version < 1) {
    return { ok: false, error: "wrong-file" };
  }
  if (o.version > SETTINGS_FILE_VERSION) return { ok: false, error: "newer-version" };
  const raw = o.settings;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "wrong-file" };
  }
  const entries: Record<string, string> = {};
  let skipped = 0;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (
      SETTINGS_FILE_KEYS.includes(key) &&
      typeof value === "string" &&
      value.length <= SETTINGS_VALUE_MAX_CHARS
    ) {
      entries[key] = value;
    } else skipped++;
  }
  if (Object.keys(entries).length === 0) return { ok: false, error: "no-settings" };
  return { ok: true, entries, skipped, groups: groupsPresent(entries) };
}

/** The string-table key of the wording for each failure, for the message shown to the person. */
export function settingsFileErrorKey(error: SettingsFileError): MessageKey {
  switch (error) {
    case "too-large":
      return "settingsFile.tooLarge";
    case "not-json":
      return "settingsFile.notJson";
    case "wrong-file":
      return "settingsFile.wrongFile";
    case "newer-version":
      return "settingsFile.newerVersion";
    case "no-settings":
      return "settingsFile.noSettings";
  }
}
