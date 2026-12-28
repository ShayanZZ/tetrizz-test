// @ts-nocheck
import { versusLobbyState } from "../versus/lobby";
import { perfState } from "./metrics";

/**
 * The page's shared settings and constants: board size, handling, effects and the helpers that
 * derive values from them.
 */

/** Settings that change while the page runs: board size, handling, effects and practice options. */
export const configState = {
  gaugeWeak: new WeakMap(),
  COLS: 10,
  VIS: 20,
  ROWS: undefined,
  _balancePending: false,
  practice: undefined,
  practiceNextGarbage: 0,
  mode: "endless",
  DAS: undefined,
  ARR: undefined,
  sdfIdx: undefined,
  fxStrength: undefined,
  clearFx: undefined,
  boardFlash: undefined,
  gridVis: undefined,
  colorTheme: "classic",
  swipeSens: 5,
  blockShape: "rounded",
  blockStyle: "matt",
};

/** The current board size as read-only getters. */
export const dims = {
  get cols() {
    return configState.COLS;
  },
  get rows() {
    return configState.ROWS;
  },
};

/** Publishes the window height as the CSS variable `--dvh`. */
export const setDVH = () => {
  document.documentElement.style.setProperty("--dvh", window.innerHeight + "px");
};

/** Hidden rows above the visible board, where pieces spawn. */
export const HID = 3;

configState.ROWS = configState.VIS + HID;

/** Lock delay, lock reset limit, lines to finish a sprint, and the length of an ultra game. */
export const LOCK_MS = 500,
  MAX_RESETS = 15,
  SPRINT_LINES = 40,
  ULTRA_MS = 120000;

/** Every game mode id. */
export const MODE_SET = new Set(["endless", "ultra", "sprint", "wide", "practice", "vsbot"]);

/** Practice options before the player changes any. */
export const PRACTICE_DEFAULTS = {
  level: 1,
  levelUp: true,
  garbage: 0,
  mess: 25,
  disableHold: false,
  infiniteHold: false,
  disableLock: false,
  width: 10,
  height: 20,
  autoGarbage: false,
  autoIntervalMin: 8,
  autoIntervalMax: 15,
  autoMin: 1,
  autoMax: 4,
  boards: [],
  boardSel: -1,
  startExtras: null,
};

configState.practice = { ...PRACTICE_DEFAULTS };

/** Board width of a mode. */
export function colsForMode(m) {
  if (m === "wide") return 4;
  if (m === "practice") return configState.practice.width;
  if (m === "vsbot")
    return versusLobbyState.vs !== undefined && versusLobbyState.vs.submode === "wide" ? 4 : 10;
  return 10;
}

/** Visible board height of a mode. */
export function visForMode(m) {
  if (m === "practice") return configState.practice.height;
  if (m === "wide") return 26;
  if (m === "vsbot")
    return versusLobbyState.vs !== undefined && versusLobbyState.vs.submode === "wide" ? 26 : 20;
  return 20;
}

/** Factory values of the handling and effect settings. `sdf` is an index into `SDF_OPTS`. */
export const DEFAULTS = {
  das: 150,
  arr: 30,
  sdf: 3,
  fx: 60,
  clearFx: 60,
  boardFlash: 60,
  grid: 60,
};

configState.DAS = DEFAULTS.das;

configState.ARR = DEFAULTS.arr;

configState.sdfIdx = DEFAULTS.sdf;

configState.fxStrength = DEFAULTS.fx;

configState.clearFx = DEFAULTS.clearFx;

configState.boardFlash = DEFAULTS.boardFlash;

configState.gridVis = DEFAULTS.grid;

configState.motion = "auto";

/** Which online backend is tried first: `auto` or one of the configured ones. */
configState.onlineBackend = "auto";

/** How much of the clear-particle strength each adaptive quality tier keeps. */
const CLEAR_SCALE_BY_TIER = [1, 0.5, 0];

/** Strength of the line-clear effect, reduced when the frame rate forces a lower quality tier. */
export const clearScale = () => (configState.clearFx / 60) * CLEAR_SCALE_BY_TIER[perfState.tier];

/** Grid visibility as a factor of its reference value. */
export const gridScale = () => configState.gridVis / 36;

/** Selectable block shapes. */
export const BLOCK_SHAPES = ["rounded", "square", "flat", "circle", "tile", "angle"];

/** Selectable block finishes. */
export const BLOCK_FINISHES = ["matt", "bevel", "glossy", "glassy", "outline", "brick"];

/** Whether the browser provides `Path2D`. */
export const HAS_PATH2D = typeof Path2D !== "undefined";

/** Soft drop factors on offer; `Infinity` drops to the floor at once. */
export const SDF_OPTS = [1, 2, 3, 4, 5, 6, Infinity];

/** Milliseconds between soft drop steps, 0 when the soft drop is instant. */
export const softMs = () => {
  const f = SDF_OPTS[configState.sdfIdx];
  return f === Infinity ? 0 : Math.round(140 / f);
};

/** Limits `v` to the range from `a` to `b`. */
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Linear interpolation from `a` to `b`. */
export const lerp = (a, b, t) => a + (b - a) * t;

/** Matches devices whose main pointer is a finger. */
export const MOBILE = window.matchMedia("(pointer:coarse)");

const OS_REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)");

/** Reduced-motion choice: "auto" follows the operating system, "on" and "off" override it. */
export const MOTION_MODES = ["auto", "on", "off"];

/** Whether motion is reduced, by the player's setting or, on auto, by the system's. */
export const isReducedMotion = () =>
  configState.motion === "on" || (configState.motion === "auto" && OS_REDUCED_MOTION.matches);

/** Copies plain data through JSON. */
export const deepCopy = (o) => JSON.parse(JSON.stringify(o));

export { VS } from "./glyphs";

/** Does nothing. */
export const noop = () => {};

/** Whether the chosen look paints a group of cells as one object instead of cell by cell. */
export const drawsWhole = () =>
  ["flat", "angle"].includes(configState.blockShape) ||
  ["outline", "brick"].includes(configState.blockStyle);
