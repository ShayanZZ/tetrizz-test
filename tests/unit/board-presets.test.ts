import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { pseudoMessage } from "../../apps/web/src/core/i18n";
import { messages } from "../../apps/web/src/i18n/locales/en";
import { useMessagesForTest } from "../../apps/web/src/i18n";
import { boardCategory, boardName, boardNote } from "../../apps/web/src/practice/board-labels";
import {
  PRACTICE_PRESETS,
  PRESET_CATEGORY_KEYS,
  PRESET_CATEGORY_STORED,
  categoryOfStored,
  isPresetBoard,
  presetByName,
  presetGrid,
  presetTypes,
} from "../../apps/web/src/practice/presets";

const web = resolve(__dirname, "../../apps/web/src");

/** The names every earlier version stored in a player's list. They are identities: this list never changes. */
const STORED_NAMES = [
  "TETRIS WELL RIGHT",
  "TETRIS WELL LEFT",
  "TSD A",
  "TSD A (MIRROR)",
  "TSD B",
  "TSD B (MIRROR)",
  "TSD C",
  "TSD D",
  "TST A",
  "TST A (MIRROR)",
  "TST B",
  "TST B (MIRROR)",
  "TST C",
  "PC SETUP 1",
  "PC SETUP 2",
  "4-WIDE START",
  "CLEAN GARBAGE",
  "CHEESE GARBAGE",
];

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

describe("preset boards", () => {
  it("are the 18 positions earlier versions stored, under the same names, in the same order", () => {
    expect(PRACTICE_PRESETS.map((p) => p.name)).toEqual(STORED_NAMES);
    expect(new Set(STORED_NAMES).size).toBe(18);
  });

  it("every preset is a well-formed 10-wide position", () => {
    for (const p of PRACTICE_PRESETS) {
      expect(p.rows.length, p.name).toBeGreaterThan(0);
      expect(p.rows.length, p.name).toBeLessThanOrEqual(20);
      for (const row of p.rows) expect(row, p.name).toMatch(/^[.#IJLOSTZ]{10}$/);
      expect(p.queue, p.name).toMatch(/^[IJLOSTZ]*$/);
      expect(p.leftover, p.name).toMatch(/^[IJLOSTZ]*$/);
    }
  });

  it("presetGrid sits the rows at the bottom of 20 rows (0 empty, 1 to 7 a piece, 8 garbage)", () => {
    const tsdA = presetGrid(presetByName("TSD A")!);
    expect(tsdA).toHaveLength(20);
    expect(tsdA.slice(0, 17).every((r) => r.every((v) => v === 0))).toBe(true);
    expect(tsdA[17]).toEqual([3, 0, 0, 7, 7, 0, 5, 0, 0, 0]);
    expect(presetGrid(presetByName("CLEAN GARBAGE")!)[12]).toEqual([8, 0, 8, 8, 8, 8, 8, 8, 8, 8]);
  });

  it("presetTypes turns piece letters into piece numbers and drops anything else", () => {
    expect(presetTypes("IOSZ")).toEqual([0, 3, 4, 6]);
    expect(presetTypes("")).toEqual([]);
    expect(presetTypes(null)).toEqual([]);
    expect(presetTypes("I?T")).toEqual([0, 5]);
  });

  it("a copy is recognised by its flag, or by its name and exact grid (lists saved before the flag)", () => {
    const p = presetByName("TSD B")!;
    const grid = presetGrid(p);
    expect(isPresetBoard({ name: "TSD B", cols: 10, grid })).toBe(true);
    expect(isPresetBoard({ name: "ANYTHING", preset: true })).toBe(true);
    expect(isPresetBoard({ name: "TSD B", cols: 10, grid, edited: true })).toBe(false);
    expect(
      isPresetBoard({ name: "TSD B", cols: 10, grid: presetGrid(presetByName("TSD C")!) }),
    ).toBe(false);
    expect(isPresetBoard({ name: "MINE", cols: 10, grid })).toBe(false);
    expect(isPresetBoard(null)).toBe(false);
  });

  it("every category has its stored text and its key, and the stored text finds it again", () => {
    for (const id of Object.keys(
      PRESET_CATEGORY_STORED,
    ) as (keyof typeof PRESET_CATEGORY_STORED)[]) {
      expect(categoryOfStored(PRESET_CATEGORY_STORED[id])).toBe(id);
      expect(PRESET_CATEGORY_KEYS[id] in messages).toBe(true);
    }
    expect(categoryOfStored("SOMETHING ELSE")).toBeUndefined();
  });
});

describe("preset text from the table", () => {
  it("English reads exactly as the stored text did before the string table", () => {
    // If the English wording is improved later, change the table and this expectation; never the
    // stored `name`, `note` or category text in `practice/presets.ts`.
    for (const p of PRACTICE_PRESETS) {
      expect(messages[p.nameKey as keyof typeof messages], p.name).toBe(p.name);
      expect(messages[p.noteKey as keyof typeof messages], p.name).toBe(p.note);
      expect(messages[PRESET_CATEGORY_KEYS[p.category] as keyof typeof messages], p.name).toBe(
        PRESET_CATEGORY_STORED[p.category],
      );
    }
  });

  it("a preset copy is shown from the table, in the language showing now", () => {
    const p = presetByName("TST A (MIRROR)")!;
    const copy = { name: p.name, note: p.note, cat: PRESET_CATEGORY_STORED[p.category] };
    expect(boardName(copy)).toBe("TST A (MIRROR)");
    expect(boardNote(copy)).toBe("Mirrored T-spin triple.");
    expect(boardCategory(copy)).toBe("T-SPIN TRIPLE");
    useMessagesForTest(pseudoTable());
    expect(boardName(copy)).toBe(pseudoMessage("TST A (MIRROR)"));
    expect(boardNote(copy)).toBe(pseudoMessage("Mirrored T-spin triple."));
    expect(boardCategory(copy)).toBe(pseudoMessage("T-SPIN TRIPLE"));
  });

  it("presets that say the same thing share one note", () => {
    const keys = ["TSD A", "TSD B", "TSD C", "TSD D"].map((n) => presetByName(n)!.noteKey);
    expect(new Set(keys).size).toBe(1);
  });

  it("a name or note the player typed, or the page wrote when saving, is shown as stored", () => {
    useMessagesForTest(pseudoTable());
    expect(boardName({ name: "MY TSD" })).toBe("MY TSD");
    expect(boardNote({ name: "MY TSD", note: "Saved from a practice game." })).toBe(
      "Saved from a practice game.",
    );
    expect(boardCategory({ cat: "OLD CATEGORY" })).toBe("OLD CATEGORY");
    expect(boardName(null)).toBe("");
    expect(boardNote(undefined)).toBe("");
    expect(boardCategory({})).toBe("");
  });

  it("a preset whose note the player changed keeps that note, and one that was edited keeps its translated name", () => {
    useMessagesForTest(pseudoTable());
    const p = presetByName("PC SETUP 1")!;
    expect(boardNote({ name: p.name, note: "my own note" })).toBe("my own note");
    expect(boardName({ name: p.name, note: p.note })).toBe(pseudoMessage("PC SETUP 1"));
  });
});

describe("the Board Library code", () => {
  /** The code without its comments: a comment may still name what a function does in English. */
  const code = (path: string) =>
    readFileSync(resolve(web, path), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");

  it("writes no English sentence, tooltip or button label of its own any more", () => {
    const board = code("practice/board-library.ts");
    const boot = code("boot/16-snapshot.ts");
    const fumen = code("practice/fumen.ts");
    const practice = code("practice/practice.ts");
    for (const english of [
      "No saved boards",
      "exported ✓",
      "skipped (invalid",
      "Move up",
      "Move down",
      "Drag to reorder",
      "View & edit",
      "Rename this board",
      "cannot be undone",
      "SAVE & EXIT",
      "KEEP EDITING",
      "DISCARD",
      "EMPTY — RANDOM BAG",
      "BOARD IS",
      "Board saved",
      " BLOCKS",
      "PRESET",
      "BOARD ",
      "PRACTICE ",
      "IMPORTED",
    ])
      expect(board, english).not.toContain(english);
    for (const english of [
      "Could not read that file",
      "All boards removed",
      "DELETE ALL",
      "presets added",
      "presets refreshed",
      "from easiest to hardest",
      "Empty board —",
      '"NEW "',
    ])
      expect(boot, english).not.toContain(english);
    for (const english of ["Paste a fumen code", "Invalid fumen code", "Fumen of", "FUMEN "])
      expect(fumen, english).not.toContain(english);
    for (const english of ["LEFTOVER", "(ANY ORDER)", '"THEN "', '"NEXT "'])
      expect(practice, english).not.toContain(english);
  });

  it("the preset data lives only in practice/presets.ts", () => {
    expect(code("practice/board-library.ts")).not.toContain("TETRIS WELL");
    expect(code("boot/16-snapshot.ts")).not.toContain("PRACTICE_PRESETS = [");
  });
});
