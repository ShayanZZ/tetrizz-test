import { tPlain } from "../i18n";
import { PRESET_CATEGORY_KEYS, categoryOfStored, presetByName } from "./presets";

/**
 * The text of a saved board as the player reads it. A board the page itself named (a preset copy,
 * still carrying the preset's stored name) is shown from the string table in the language showing
 * now; a name or note the player typed, or one the page wrote when a board was saved, is shown as
 * stored. Nothing here changes what is stored.
 */

/** The parts of a saved board these functions read. */
export interface BoardText {
  name?: unknown;
  note?: unknown;
  cat?: unknown;
}

/** What goes between the facts of a board's line ("PRESET · TETRIS · 24 BLOCKS"). */
export const FACT_SEPARATOR = " · ";

/** The board's name: the preset's own name in the current language, else the stored name. */
export function boardName(board: BoardText | null | undefined): string {
  if (!board) return "";
  const preset = presetByName(board.name);
  return preset ? tPlain(preset.nameKey) : String(board.name ?? "");
}

/** The board's note: a preset's own note in the current language, else the stored note. */
export function boardNote(board: BoardText | null | undefined): string {
  if (!board) return "";
  const preset = presetByName(board.name);
  if (preset && board.note === preset.note) return tPlain(preset.noteKey);
  return String(board.note ?? "");
}

/** The category of a preset copy in the current language, else the stored text (empty when none). */
export function boardCategory(board: BoardText | null | undefined): string {
  if (!board || !board.cat) return "";
  const category = categoryOfStored(board.cat);
  return category ? tPlain(PRESET_CATEGORY_KEYS[category]) : String(board.cat);
}
