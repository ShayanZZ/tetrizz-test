// @ts-nocheck

/** State of the running single board game and of its input. */

/** The board, piece, queue, score and flags of the running game. */
export const game = {
  board: undefined,
  queue: [],
  hold: null,
  holdUsed: false,
  piece: null,
  score: 0,
  lines: 0,
  level: 1,
  combo: -1,
  maxCombo: 0,
  b2bChain: 0,
  pieces: 0,
  playMs: 0,
  gravMs: 1000,
  gravT: 0,
  partPoolUsed: 0,
  particles: [],
  state: "menu",
  muted: false,
  musicVolume: 50,
  volume: 80,
  lastTs: 0,
  statAcc: 0,
  CELL: 20,
  MINI: 20,
  countdownRemaining: 0,
  countdownPhase: "",
  pausedFrom: null,
  restartHoldState: { active: false, start: 0, raf: null },
  softHeld: false,
  btnSoft: false,
  swipeSoft: false,
  hist: [],
  redoStack: [],
  editMode: false,
  editTool: "paint",
  editDrawing: false,
  editErase: false,
  editLast: null,
  editPointerId: null,
  editStroke: false,
  editStrokeCells: new Set(),
  pieceModalTarget: null,
  holdRepeat: { timeout: null, interval: null },
  activeValueFinish: null,
  gestures: {
    tap: "rotateCW",
    swipeUp: "rotate180",
    swipeDown: "soft",
    flickDown: "hard",
    flickUp: "hold",
  },
};

/** Number of particles that exist; they are reused. */
export const PART_POOL_SIZE = 512;

/** The reused particle objects. */
export const partPool = [];

/** How long the restart control must be held. */
export const RESTART_HOLD_MS = 1000;

/** Held directions and their DAS and ARR timers. */
export const input = { left: false, right: false, down: false, dir: 0, dasT: 0, arrT: 0 };

/** Soft drop is on while any of its three sources holds it. */
export function recomputeSoft() {
  input.down = game.softHeld || game.btnSoft || game.swipeSoft;
}

/** Actions that can be assigned to each touch gesture. */
export const GESTURE_ACTS = {
  tap: ["rotateCW", "rotateCCW", "rotate180", "hold", "hard", "none"],
  swipeUp: ["rotate180", "hold", "hard", "rotateCW", "rotateCCW", "none"],
  swipeDown: ["soft", "hard", "none"],
  flickDown: ["hard", "soft", "none"],
  flickUp: ["hold", "hard", "rotateCW", "rotateCCW", "rotate180", "none"],
};
