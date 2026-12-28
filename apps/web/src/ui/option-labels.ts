import { tPlain, type MessageKey } from "../i18n";

/**
 * The names of the choices that Options and the key-binding lists show, as keys of the string
 * table. Code asks for the text with the functions below when it writes a value, and writes it
 * again after a language change (`ui/settings.ts` does that in one listener).
 */
type KeyMap = Readonly<Record<string, MessageKey>>;

const SHAPE_KEYS: KeyMap = {
  rounded: "shape.rounded",
  square: "shape.square",
  flat: "shape.flat",
  circle: "shape.circle",
  tile: "shape.tile",
  angle: "shape.angle",
};

const FINISH_KEYS: KeyMap = {
  matt: "finish.matt",
  bevel: "finish.bevel",
  glossy: "finish.glossy",
  glassy: "finish.glassy",
  outline: "finish.outline",
  brick: "finish.brick",
};

const COLOR_THEME_KEYS: KeyMap = {
  classic: "colorTheme.classic",
  neon: "colorTheme.neon",
  pastel: "colorTheme.pastel",
  mono: "colorTheme.mono",
  lcd: "colorTheme.lcd",
};

const GESTURE_KEYS: KeyMap = {
  rotateCW: "gesture.rotateCW",
  rotateCCW: "gesture.rotateCCW",
  rotate180: "gesture.rotate180",
  hold: "gesture.hold",
  hard: "gesture.hard",
  soft: "gesture.soft",
  none: "gesture.none",
};

/** The built-in handling presets are known by their English id; a preset the player saved has only its own name. */
const BUILTIN_PRESET_KEYS: KeyMap = {
  DEFAULT: "preset.default",
  RELAXED: "preset.relaxed",
  FAST: "preset.fast",
  INSTANT: "preset.instant",
};

const GHOST_KEYS: KeyMap = { off: "common.off", gray: "value.gray", color: "value.color" };

const MOTION_KEYS: KeyMap = { auto: "common.auto", on: "common.on", off: "common.off" };

/** Only the words are translated; a backend's own name (SUPABASE, MQTT) is shown as it is. */
const BACKEND_KEYS: KeyMap = { auto: "common.auto", server: "backend.server" };

function label(map: KeyMap, id: string, fallback: string): string {
  const key = map[id];
  return key ? tPlain(key) : fallback;
}

/** ON or OFF. */
export const onOff = (on: boolean): string => tPlain(on ? "common.on" : "common.off");

/** The shown name of a block shape; an unknown id is shown in capitals. */
export const shapeLabel = (id: string): string => label(SHAPE_KEYS, id, id.toUpperCase());

/** The shown name of a block finish. */
export const finishLabel = (id: string): string => label(FINISH_KEYS, id, id.toUpperCase());

/** The shown name of a colour theme. */
export const colorThemeLabel = (id: string): string =>
  label(COLOR_THEME_KEYS, id, id.toUpperCase());

/** The name of a gesture's action; a dash for a gesture with nothing set. */
export const gestureLabel = (id: string | undefined): string => label(GESTURE_KEYS, id ?? "", "—");

/** The shown name of a ghost piece mode. */
export const ghostLabel = (id: string): string => label(GHOST_KEYS, id, id.toUpperCase());

/** The shown name of a motion setting. */
export const motionLabel = (id: string): string => label(MOTION_KEYS, id, id.toUpperCase());

/** The shown name of an online backend. */
export const backendLabel = (id: string): string => label(BACKEND_KEYS, id, id.toUpperCase());

/** What a handling preset's chip says: a built-in is translated, a saved one shows the name it was saved under. */
export const presetLabel = (name: string): string => label(BUILTIN_PRESET_KEYS, name, name);
