/** The light around a board: its wrapper's ::after (34-angle-cut.css), so it moves with the board. */
import { DEFAULTS, configState, isReducedMotion } from "../core/config";
import { perfState } from "../core/metrics";

const REST = 0.28;
const COMBO_CAP = 6;

function stopBeats(el?: Element | null): void {
  for (const a of document.getAnimations?.() ?? [])
    if (a.id === "combo" && (!el || (a.effect as KeyframeEffect).target === el)) a.cancel();
}

/** One flash per line clear, stronger with its size, and a beat while a combo lasts. */
export function pulseBoard(
  cv: Element | null,
  lines: number,
  spin: boolean,
  perfect: boolean,
  combo: number,
): void {
  const el = cv?.parentElement;
  if (!el?.animate) return;
  stopBeats(el);
  // The BOARD FLASH setting scales the flash and the beat; the default is the designed strength.
  const strength = (configState.boardFlash ?? DEFAULTS.boardFlash) / DEFAULTS.boardFlash;
  if (!lines || !strength || perfState.tier >= 2) return;
  const scaled = (top: number) => Math.min(1, REST + (top - REST) * strength);
  const peak = scaled(spin || perfect || lines >= 4 ? 1 : ([0.5, 0.65, 0.8][lines - 1] ?? 1));
  const at = (opacity: number) => ({ opacity });
  const pseudoElement = "::after";
  // The flash is the first beat of a combo: same shape and length, and the beats follow on from it.
  const k = Math.min(Math.max(combo, 0), COMBO_CAP) / COMBO_CAP;
  const beats = k > 0 && !isReducedMotion();
  const duration = beats ? 1200 - 300 * k : 540;
  const shape = (top: number) => [at(REST), { opacity: top, offset: 0.2 }, at(REST)];
  const timing = { duration, easing: "ease-out", pseudoElement };
  if (beats)
    el.animate(shape(scaled(REST + 0.2 * k)), {
      ...timing,
      easing: "ease-in-out",
      id: "combo",
      delay: duration,
      iterations: Infinity,
    });
  el.animate(shape(peak), timing);
}

/** A board that has lost goes dark until the next game. */
export function darkenBoard(cv: Element | null): void {
  const el = cv?.parentElement;
  if (!el) return;
  stopBeats(el);
  el.classList.add("light-out");
}

/** A new or finished game: no beats left over, and every board lit again. */
export function resetBoardLights(): void {
  if (typeof document === "undefined") return;
  stopBeats();
  for (const el of document.querySelectorAll?.(".light-out") ?? [])
    el.classList.remove("light-out");
}
