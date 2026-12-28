/**
 * Allowed ranges of the numeric options. The steppers, the typed values, the saved settings, the
 * imported settings and the rules sent to online guests all read them from here, so a range is
 * changed in one place. Margins are in seconds, as the rules screen shows them.
 */
export const LIMITS = {
  das: { min: 0, max: 1000 },
  arr: { min: 0, max: 500 },
  /** Board motion; above 200 % the board moves more than the screen can show. */
  fx: { min: 0, max: 200 },
  /** Clear particles; the particle code caps the strength at 2x (120), so more would change nothing. */
  clearFx: { min: 0, max: 120 },
  /** Light flash around the board on clears and combos; at 100 a single clear is already bright. */
  boardFlash: { min: 0, max: 100 },
  grid: { min: 0, max: 100 },
  ghostOpacity: { min: 0, max: 100 },
  swipeSens: { min: 1, max: 10 },
  level: { min: 0, max: 99 },
  width: { min: 4, max: 20 },
  height: { min: 4, max: 40 },
  garbage: { min: 0, max: 40 },
  mess: { min: 0, max: 100 },
  autoInterval: { min: 1, max: 3600 },
  autoLines: { min: 0, max: 40 },
  rounds: { min: 1, max: 99 },
  /** Gravity in G; 20 G drops a piece to the floor at once. */
  grav: { min: 0.0001, max: 20 },
  gravInc: { min: 0, max: 1 },
  gravMarginSec: { min: 0, max: 3600 },
  gMult: { min: 0, max: 100 },
  gMarginSec: { min: 0, max: 3600 },
  gInc: { min: 0, max: 1 },
} as const;

/**
 * How many decimals each decimal option keeps: what its buttons round to, how many its value box
 * shows and how many a typed value may have. A value typed with more is refused, and the hint
 * under the box says so, instead of being rounded behind the player's back. Whole-number options have no entry. The two margins are in seconds on screen but
 * kept in milliseconds, so three decimals is the most they can hold.
 */
export const DIGITS = {
  grav: 4,
  gravInc: 6,
  gravMargin: 3,
  gMult: 4,
  gMargin: 3,
  gInc: 6,
  pps: 2,
} as const;
