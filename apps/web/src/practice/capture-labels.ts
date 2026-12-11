import { tPlain, type MessageKey } from "../i18n";
import { FACT_SEPARATOR } from "./board-labels";

/**
 * The text of the capture preview's info line. The detector (`capture.ts`) hands back the keys of
 * its notes, not text, so the line is written in the language showing when it is drawn.
 */

/** The keys of the notes the detector can attach to a read board. */
export type CaptureNoteKey = Extract<MessageKey, `capture.note${string}`>;

/** The notes by what they say; `capture.ts` attaches these to a read board. */
export const CAPTURE_NOTE = {
  noBlocks: "capture.noteNoBlocks",
  narrower: "capture.noteNarrower",
  clipped: "capture.noteClipped",
  grey: "capture.noteGrey",
} as const satisfies Record<string, CaptureNoteKey>;

/** The parts of a read board the info line shows. */
export interface CaptureRead {
  blocks: number;
  cols: number;
  vis: number;
  notes: readonly CaptureNoteKey[];
}

/** Between the sentences of the detector's notes, which are one fact of the info line. */
export const NOTE_SEPARATOR = " ";

/** The detector's notes as one piece of text (empty when there are none). */
export function captureNotesText(notes: readonly CaptureNoteKey[]): string {
  return notes.map((key) => tPlain(key)).join(NOTE_SEPARATOR);
}

/** The info line under the preview: the facts about the read board, then the notes as one fact. */
export function captureInfoText(read: CaptureRead, cellPx: number): string {
  const facts = [
    tPlain("capture.info", {
      blocks: String(read.blocks),
      cols: String(read.cols),
      rows: String(read.vis),
      px: String(cellPx),
    }),
  ];
  const notes = captureNotesText(read.notes);
  if (notes) facts.push(notes);
  return facts.join(FACT_SEPARATOR);
}
