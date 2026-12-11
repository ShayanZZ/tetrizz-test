import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { pseudoMessage } from "../../apps/web/src/core/i18n";
import { messages } from "../../apps/web/src/i18n/locales/en";
import { tPlain, useMessagesForTest } from "../../apps/web/src/i18n";
import {
  CAPTURE_NOTE,
  captureInfoText,
  captureNotesText,
} from "../../apps/web/src/practice/capture-labels";

const web = resolve(__dirname, "../../apps/web/src");

function pseudoTable(): Record<string, string> {
  return Object.fromEntries(Object.entries(messages).map(([k, v]) => [k, pseudoMessage(v)]));
}

/** The language switch writes `lang` and `dir` on the page and refills marked elements; a bare page is enough here. */
beforeAll(() => {
  vi.stubGlobal("document", { documentElement: {}, querySelectorAll: () => [] });
});
afterAll(() => {
  vi.unstubAllGlobals();
});
afterEach(() => useMessagesForTest(null));

const NARROWER =
  "The selection is narrower than the board — placed in the middle (use ◀ ▶ to move it).";
const CLIPPED = "Stack is taller than the board — top rows were cut.";
const GREY = "(grey-only board)";

describe("the capture preview's info line", () => {
  it("reads in English as the code wrote it before the string table", () => {
    const read = { blocks: 24, cols: 10, vis: 20 };
    expect(captureInfoText({ ...read, notes: [] }, 18)).toBe(
      "24 blocks · 10×20 board · cell ≈ 18 px",
    );
    expect(captureInfoText({ ...read, notes: [CAPTURE_NOTE.narrower] }, 18)).toBe(
      `24 blocks · 10×20 board · cell ≈ 18 px · ${NARROWER}`,
    );
    expect(
      captureInfoText(
        { ...read, notes: [CAPTURE_NOTE.narrower, CAPTURE_NOTE.clipped, CAPTURE_NOTE.grey] },
        18,
      ),
    ).toBe(`24 blocks · 10×20 board · cell ≈ 18 px · ${NARROWER} ${CLIPPED} ${GREY}`);
    expect(captureInfoText({ ...read, notes: [CAPTURE_NOTE.clipped, CAPTURE_NOTE.grey] }, 7)).toBe(
      `24 blocks · 10×20 board · cell ≈ 7 px · ${CLIPPED} ${GREY}`,
    );
    expect(captureInfoText({ ...read, notes: [CAPTURE_NOTE.grey] }, 7)).toBe(
      `24 blocks · 10×20 board · cell ≈ 7 px · ${GREY}`,
    );
    expect(
      captureInfoText({ blocks: 0, cols: 10, vis: 20, notes: [CAPTURE_NOTE.noBlocks] }, 12),
    ).toBe("0 blocks · 10×20 board · cell ≈ 12 px · No blocks found in the selection.");
  });

  it("has no notes part when the detector had nothing to say", () => {
    expect(captureNotesText([])).toBe("");
    expect(captureInfoText({ blocks: 1, cols: 4, vis: 4, notes: [] }, 3).endsWith(" px")).toBe(
      true,
    );
  });

  it("is written in the language showing when it is drawn, notes included", () => {
    const read = {
      blocks: 24,
      cols: 10,
      vis: 20,
      notes: [CAPTURE_NOTE.narrower, CAPTURE_NOTE.clipped, CAPTURE_NOTE.grey],
    };
    const english = captureInfoText(read, 18);
    useMessagesForTest(pseudoTable());
    const pseudo = captureInfoText(read, 18);
    expect(pseudo).not.toBe(english);
    // the numbers and the order of the facts survive; the words do not
    expect(pseudo).toContain("24");
    expect(pseudo).toContain("10×20");
    for (const note of [NARROWER, CLIPPED, GREY]) {
      expect(pseudo, note).toContain(pseudoMessage(note));
      expect(pseudo, note).not.toContain(note);
    }
    useMessagesForTest(null);
    expect(captureInfoText(read, 18)).toBe(english);
  });
});

describe("the capture window's notes", () => {
  it("read in English as the code wrote them before the string table", () => {
    expect(tPlain("capture.imageUnreadable")).toBe("Could not read that image.");
    expect(tPlain("capture.screenUnsupported")).toBe(
      "Screen capture is not supported in this browser.",
    );
    expect(tPlain("capture.chooseWindow")).toBe(
      "Choose the window or screen that shows the board…",
    );
    expect(tPlain("capture.screenCancelled")).toBe("Screen capture was cancelled.");
    expect(tPlain("capture.cameraUnavailable")).toBe("Camera is not available here.");
    expect(
      tPlain("capture.freezeSoon", { seconds: "3", button: tPlain("library.captureFrame") }),
    ).toBe(
      "Switch to the board window if needed — the frame freezes automatically in 3 seconds, or click CAPTURE FRAME now.",
    );
    expect(tPlain("capture.dragPlayfield")).toBe("Drag on the image to select the playfield.");
    expect(tPlain("capture.dragAnything")).toBe(
      "Drag over the board — or over the whole screenshot, or just the stack. The detector finds the cells, the field and the stack by itself.",
    );
    expect(tPlain("capture.selectionTooSmall")).toBe(
      "Selection too small — drag across the whole playfield.",
    );
    expect(tPlain("capture.needImage")).toBe("Load or capture an image first.");
    expect(tPlain("capture.needSelection")).toBe(
      "Drag on the image to select an area first — the whole screenshot, just the board, or only the stack all work.",
    );
    expect(tPlain("capture.noBlocksInArea")).toBe(
      "Could not find any blocks to read in that area. Try a bigger area that includes some coloured blocks.",
    );
    expect(tPlain("capture.nothingToSave")).toBe("No blocks found — nothing to save.");
    expect(tPlain("capture.boardSaved", { n: "24", library: tPlain("library.saved") })).toBe(
      "Board saved ✓ (24 blocks) — it is selected in Saved Boards below.",
    );
    expect(tPlain("capture.boardSaved", { n: "1", library: tPlain("library.saved") })).toBe(
      "Board saved ✓ (1 blocks) — it is selected in Saved Boards below.",
    );
    expect(tPlain("capture.savedNote")).toBe("Captured from an image.");
  });

  it("change in the test language and come back", () => {
    const keys = Object.keys(messages).filter((k) => k.startsWith("capture.")) as Array<
      keyof typeof messages
    >;
    expect(keys.length).toBe(20);
    const english = keys.map((k) => tPlain(k));
    useMessagesForTest(pseudoTable());
    const pseudo = keys.map((k) => tPlain(k));
    pseudo.forEach((text, i) => expect(text, keys[i]).not.toBe(english[i]));
    useMessagesForTest(null);
    expect(keys.map((k) => tPlain(k))).toEqual(english);
  });

  it("the detector's notes are exactly the capture.note* keys of the table", () => {
    const inTable = Object.keys(messages)
      .filter((k) => k.startsWith("capture.note"))
      .sort();
    expect(Object.values(CAPTURE_NOTE).sort()).toEqual(inTable);
  });
});

describe("the capture code", () => {
  /** The code without its comments: a comment may still name what a function does in English. */
  const code = (path: string) =>
    readFileSync(resolve(web, path), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");

  it("writes no English sentence of its own any more", () => {
    const capture = code("practice/capture.ts");
    for (const english of [
      "Could not read that image",
      "Screen capture",
      "Choose the window",
      "Camera is not available",
      "Switch to the board window",
      "Drag on the image",
      "Drag over the board",
      "Selection too small",
      "Load or capture an image",
      "Could not find any blocks",
      "nothing to save",
      "Board saved",
      "Captured from an image",
      "No blocks found",
      "narrower than the board",
      "Stack is taller",
      "grey-only",
      " blocks · ",
      " board · cell",
    ]) {
      expect(capture, english).not.toContain(english);
    }
  });
});
