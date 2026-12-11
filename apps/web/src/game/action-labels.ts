import { t, tPlain } from "../i18n";

/**
 * The words of the action line and the banners that show while a game runs: what a lock cleared
 * (SINGLE, T-SPIN MINI SINGLE, TETRIS) and the line under it (`+800 · B2B ×2 · COMBO ×3`).
 */

/** Between the parts of an action line. A symbol, not a message. */
export const ACTION_SEPARATOR = " · ";

/** The names of a plain clear: one to three rows are words, four rows is a TETRIS. */
const ROW_KEYS = {
  1: "clear.single",
  2: "clear.double",
  3: "clear.triple",
  4: "clear.tetris",
} as const;

/** The name of a clear of `rows` rows (1 to 4); empty for anything else. */
export function clearWordText(rows: number): string {
  const key = ROW_KEYS[rows as keyof typeof ROW_KEYS];
  return key ? tPlain(key) : "";
}

/**
 * The name of a spin: `T-SPIN`, `T-SPIN MINI`, then the rows it cleared as a word. A clear of four
 * rows is named as three, as it always was.
 */
export function spinLabelText(piece: string, mini: boolean, rows: number): string {
  const spin = tPlain(mini ? "clear.spinMini" : "clear.spin", { piece });
  if (rows < 1) return spin;
  return tPlain("clear.spinLines", { spin, lines: clearWordText(Math.min(rows, 3)) });
}

/** The line under the action name: the points, then the back-to-back and combo counts when shown. */
export function actionSubText(points: number, b2b: number | null, combo: number | null): string {
  const parts = ["+" + points];
  if (b2b !== null) parts.push(tPlain("chip.b2b", { n: String(b2b) }));
  if (combo !== null) parts.push(tPlain("chip.combo", { n: String(combo) }));
  return parts.join(ACTION_SEPARATOR);
}

/**
 * The PERFECT CLEAR banner; the narrow board gets the two-line form. The line break of that form
 * is part of the message, and `tPlain` folds line breaks into spaces, so it is read with `t`
 * (the message holds no markup and no placeholder).
 */
export function perfectClearText(narrow: boolean): string {
  return narrow ? t("banner.perfectClearTall") : tPlain("banner.perfectClear");
}
