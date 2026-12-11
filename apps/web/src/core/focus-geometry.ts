/**
 * Which control the focus moves to when the player presses an arrow key or the d-pad.
 *
 * Pure: the page measures the controls and passes their boxes in. It grew out of the mode-card
 * movement of the start menu (v1.2.0) and now serves every screen and window.
 */

export type NavDir = "up" | "down" | "left" | "right";

/** A control's box in page coordinates. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** How far a candidate may reach back over the current control's edge and still count as beyond it. */
const OVERLAP_TOLERANCE = 4;

/**
 * The index in `boxes` of the best control from `current` towards `dir`, or -1 when no control
 * lies in that direction. `current` is an index into `boxes`.
 *
 * A candidate must lie beyond the current control's edge in that direction (so a wide field below
 * a button is below it, not "left" of it because its centre happens to be). Among those, the nearest
 * wins, and a candidate off to the side costs more than a farther one straight ahead.
 */
export function pickNeighbour(boxes: Box[], current: number, dir: NavDir): number {
  const cur = boxes[current];
  if (!cur) return -1;
  const vertical = dir === "up" || dir === "down";
  const cx = cur.left + cur.width / 2;
  const cy = cur.top + cur.height / 2;
  const curRight = cur.left + cur.width;
  const curBottom = cur.top + cur.height;
  let best = -1;
  let bestScore = Infinity;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (!b || i === current) continue;
    const bRight = b.left + b.width;
    const bBottom = b.top + b.height;
    // Space between the two boxes along the direction of travel (negative when they overlap there).
    const space =
      dir === "down"
        ? b.top - curBottom
        : dir === "up"
          ? cur.top - bBottom
          : dir === "right"
            ? b.left - curRight
            : cur.left - bRight;
    if (space < -OVERLAP_TOLERANCE) continue;
    // Off to the side: the gap between the two boxes' edges across the direction of travel (0 when
    // they overlap, so a wide control straight below counts as straight below).
    const gap = vertical
      ? Math.max(0, b.left - curRight, cur.left - bRight)
      : Math.max(0, b.top - curBottom, cur.top - bBottom);
    // The offset of the centres breaks ties between candidates that all overlap.
    const centreOffset = vertical
      ? Math.abs(b.left + b.width / 2 - cx)
      : Math.abs(b.top + b.height / 2 - cy);
    const score = Math.max(0, space) * 1.5 + gap * 3 + centreOffset * 0.5;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

/**
 * The index one step along the list from `current` (down and right go forward), wrapping around.
 * With no current control (-1) it starts at the first (forward) or last (backward) one.
 */
export function stepIndex(length: number, current: number, dir: NavDir): number {
  if (length <= 0) return -1;
  const forward = dir === "down" || dir === "right";
  if (current < 0 || current >= length) return forward ? 0 : length - 1;
  return (current + (forward ? 1 : -1) + length) % length;
}

/**
 * The value a slider takes when the player presses left or right on it: one `step`, or ten with
 * `big`, kept inside `min`..`max` and on the step grid.
 */
export function nudgeValue(
  value: number,
  dir: "left" | "right",
  min: number,
  max: number,
  step: number,
  big = false,
): number {
  const s = step > 0 ? step : 1;
  const delta = (dir === "right" ? 1 : -1) * s * (big ? 10 : 1);
  const raw = Math.min(max, Math.max(min, value + delta));
  const snapped = min + Math.round((raw - min) / s) * s;
  return Math.min(max, Math.max(min, Number(snapped.toFixed(6))));
}
