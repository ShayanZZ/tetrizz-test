import type { MessageKey } from "../i18n";

/**
 * The preset boards of the Board Library: positions to practise a T-spin, a perfect clear or a
 * 4-wide start from. ADD PRESETS copies them into the player's saved list.
 *
 * What the player reads (name, note, category) comes from the string table through the keys here.
 * `name`, `note` and the category's stored text are another thing: they are what a copy keeps in
 * the saved list, and the page recognises a copy by its `name`. They are identities, so they never
 * change, even when the English wording in `i18n/locales/en.ts` is improved.
 */

/** The letters a preset's rows and queues are written with (`#` is a garbage cell, `.` an empty one). */
const PRESET_LETTERS = "IJLOSTZ";

/** The groups the preset list is sorted into, easiest first. */
export type PresetCategory =
  "tetris" | "tspinDouble" | "tspinTriple" | "perfectClear" | "fourWide" | "downstack";

/** The category as a copy stores it (English, as every earlier version wrote it). */
export const PRESET_CATEGORY_STORED: Readonly<Record<PresetCategory, string>> = {
  tetris: "TETRIS",
  tspinDouble: "T-SPIN DOUBLE",
  tspinTriple: "T-SPIN TRIPLE",
  perfectClear: "PERFECT CLEAR",
  fourWide: "4-WIDE",
  downstack: "DOWNSTACK",
};

/** The category as the player reads it. */
export const PRESET_CATEGORY_KEYS: Readonly<Record<PresetCategory, MessageKey>> = {
  tetris: "boardPresetCat.tetris",
  tspinDouble: "boardPresetCat.tspinDouble",
  tspinTriple: "boardPresetCat.tspinTriple",
  perfectClear: "boardPresetCat.perfectClear",
  fourWide: "boardPresetCat.fourWide",
  downstack: "boardPresetCat.downstack",
};

/** A built-in practice board. */
export interface PracticePreset {
  /** The stored name of a copy; also how a copy is recognised. Never changes. */
  readonly name: string;
  /** The stored note of a copy. Never changes. */
  readonly note: string;
  readonly category: PresetCategory;
  /** The key of the name the player reads. */
  readonly nameKey: MessageKey;
  /** The key of the note the player reads (presets that say the same thing share one). */
  readonly noteKey: MessageKey;
  /** The bottom rows of a 10-wide board, top row first. */
  readonly rows: readonly string[];
  /** The next pieces, in order (empty: a random bag). */
  readonly queue: string;
  /** The pieces left over from the bag before the queue, in any order. */
  readonly leftover: string;
}

const TSD_NOTE = "T-spin double: slide the T under the overhang, rotate in.";
const TSD_MIRROR_NOTE = "Mirrored T-spin double.";
const TST_NOTE = "T-spin triple: slide the T over the gap, kick down into the slot.";
const TST_MIRROR_NOTE = "Mirrored T-spin triple.";
const PC_NOTE = "Perfect clear: the next 3 pieces complete it — hold helps.";

/** The presets, in the order they are listed (easiest first). */
export const PRACTICE_PRESETS: readonly PracticePreset[] = [
  {
    name: "TETRIS WELL RIGHT",
    note: "Flat stack, well on the right: drop the I for a Tetris.",
    category: "tetris",
    nameKey: "boardPreset.tetrisWellRight",
    noteKey: "boardPresetNote.wellRight",
    rows: ["...LOOJ...", "TTTLOOJJJ.", "LTTLLSSZJ.", "LTTTSSZZJ.", "LLIIIIZJJ."],
    queue: "",
    leftover: "IOSZ",
  },
  {
    name: "TETRIS WELL LEFT",
    note: "Flat stack, well on the left: drop the I for a Tetris.",
    category: "tetris",
    nameKey: "boardPreset.tetrisWellLeft",
    noteKey: "boardPresetNote.wellLeft",
    rows: ["...LOOJ...", ".LLLOOJTTT", ".LSZZJJTTJ", ".LSSZZTTTJ", ".LLSIIIIJJ"],
    queue: "",
    leftover: "IOZS",
  },
  {
    name: "TSD A",
    note: TSD_NOTE,
    category: "tspinDouble",
    nameKey: "boardPreset.tsdA",
    noteKey: "boardPresetNote.tsd",
    rows: ["L..ZZ.S...", "L...ZZSSOO", "LL.IIIISOO"],
    queue: "",
    leftover: "JT",
  },
  {
    name: "TSD A (MIRROR)",
    note: TSD_MIRROR_NOTE,
    category: "tspinDouble",
    nameKey: "boardPreset.tsdAMirror",
    noteKey: "boardPresetNote.tsdMirror",
    rows: ["...Z.SS..J", "OOZZSS...J", "OOZIIII.JJ"],
    queue: "",
    leftover: "LT",
  },
  {
    name: "TSD B",
    note: TSD_NOTE,
    category: "tspinDouble",
    nameKey: "boardPreset.tsdB",
    noteKey: "boardPresetNote.tsd",
    rows: ["...S......", "L..SSOOZZ.", "L...SOOJZZ", "LL.IIIIJJJ"],
    queue: "",
    leftover: "T",
  },
  {
    name: "TSD B (MIRROR)",
    note: TSD_MIRROR_NOTE,
    category: "tspinDouble",
    nameKey: "boardPreset.tsdBMirror",
    noteKey: "boardPresetNote.tsdMirror",
    rows: ["......Z...", ".SSOOZZ..J", "SSLOOZ...J", "LLLIIII.JJ"],
    queue: "",
    leftover: "T",
  },
  {
    name: "TSD C",
    note: TSD_NOTE,
    category: "tspinDouble",
    nameKey: "boardPreset.tsdC",
    noteKey: "boardPresetNote.tsd",
    rows: [".....S....", "L..ZZSSJJ.", "L...ZZSJOO", "LL.IIIIJOO"],
    queue: "",
    leftover: "T",
  },
  {
    name: "TSD D",
    note: TSD_NOTE,
    category: "tspinDouble",
    nameKey: "boardPreset.tsdD",
    noteKey: "boardPresetNote.tsd",
    rows: ["...JJJ....", "L..ZZJS...", "L...ZZSSOO", "LL.IIIISOO"],
    queue: "",
    leftover: "T",
  },
  {
    name: "TST A",
    note: TST_NOTE,
    category: "tspinTriple",
    nameKey: "boardPreset.tstA",
    noteKey: "boardPresetNote.tst",
    rows: ["...SS..L..", "..SS...L..", "JJLL.ZZLLT", "JOOL..ZZTT", "JOOL.IIIIT"],
    queue: "",
    leftover: "IJOSTZ",
  },
  {
    name: "TST A (MIRROR)",
    note: TST_MIRROR_NOTE,
    category: "tspinTriple",
    nameKey: "boardPreset.tstAMirror",
    noteKey: "boardPresetNote.tstMirror",
    rows: ["..J..ZZ...", "..J...ZZ..", "TJJSS.JJLL", "TTSS..JOOL", "TIIII.JOOL"],
    queue: "",
    leftover: "ILOZTS",
  },
  {
    name: "TST B",
    note: TST_NOTE,
    category: "tspinTriple",
    nameKey: "boardPreset.tstB",
    noteKey: "boardPresetNote.tst",
    rows: ["...ZZ.I...", "....ZZI...", "TTT.OOISLL", "JT..OOISSL", "JJJ.IIIISL"],
    queue: "",
    leftover: "JLOSTZ",
  },
  {
    name: "TST B (MIRROR)",
    note: TST_MIRROR_NOTE,
    category: "tspinTriple",
    nameKey: "boardPreset.tstBMirror",
    noteKey: "boardPresetNote.tstMirror",
    rows: ["...I.SS...", "...ISS....", "JJZIOO.TTT", "JZZIOO..TL", "JZIIII.LLL"],
    queue: "",
    leftover: "LJOZTS",
  },
  {
    name: "TST C",
    note: TST_NOTE,
    category: "tspinTriple",
    nameKey: "boardPreset.tstC",
    noteKey: "boardPresetNote.tst",
    rows: ["...IIII...", "....OO....", "LLL.OOSSZJ", "LT..JSSZZJ", "TTT.JJJZJJ"],
    queue: "",
    leftover: "ILOSTZ",
  },
  {
    name: "PC SETUP 1",
    note: PC_NOTE,
    category: "perfectClear",
    nameKey: "boardPreset.pcSetup1",
    noteKey: "boardPresetNote.perfectClear",
    rows: ["...IIII...", "...LLLZZ.J", "OO.LSSTZZJ", "OO.SSTTTJJ"],
    queue: "OTIJLSZ",
    leftover: "",
  },
  {
    name: "PC SETUP 2",
    note: PC_NOTE,
    category: "perfectClear",
    nameKey: "boardPreset.pcSetup2",
    noteKey: "boardPresetNote.perfectClear",
    rows: ["IIIIL.....", "ZZLLL...S.", "JZZOO..TSS", "JJJOO.TTTS"],
    queue: "TJILOSZ",
    leftover: "",
  },
  {
    name: "4-WIDE START",
    note: "Start a 4-wide combo: keep clearing inside the centre well.",
    category: "fourWide",
    nameKey: "boardPreset.fourWideStart",
    noteKey: "boardPresetNote.fourWide",
    rows: ["..I.......", ".ZI....JJJ", "ZZI....LSJ", "ZTI....LSS", "TTT....LLS"],
    queue: "",
    leftover: "O",
  },
  {
    name: "CLEAN GARBAGE",
    note: "Holes line up in stretches — dig it out with few pieces.",
    category: "downstack",
    nameKey: "boardPreset.cleanGarbage",
    noteKey: "boardPresetNote.cleanGarbage",
    rows: [
      "#.########",
      "#.########",
      "######.###",
      "######.###",
      "######.###",
      "###.######",
      "###.######",
      "###.######",
    ],
    queue: "",
    leftover: "",
  },
  {
    name: "CHEESE GARBAGE",
    note: "Messy single holes — practice downstacking.",
    category: "downstack",
    nameKey: "boardPreset.cheeseGarbage",
    noteKey: "boardPresetNote.cheeseGarbage",
    rows: [
      ".#########",
      "######.###",
      "###.######",
      "#########.",
      "#####.####",
      "#.########",
      "########.#",
      "##.#######",
      "#######.##",
      "####.#####",
    ],
    queue: "",
    leftover: "",
  },
];

/** The 20-row grid of a preset (0 empty, 1 to 7 a piece, 8 garbage), the rows sitting at the bottom. */
export function presetGrid(preset: PracticePreset): number[][] {
  const grid: number[][] = [];
  for (let i = 0; i < 20 - preset.rows.length; i++) grid.push(new Array<number>(10).fill(0));
  for (const row of preset.rows) {
    const cells = new Array<number>(10).fill(0);
    for (let x = 0; x < 10; x++) {
      const ch = row[x] ?? ".";
      cells[x] = ch === "." ? 0 : ch === "#" ? 8 : PRESET_LETTERS.indexOf(ch) + 1;
    }
    grid.push(cells);
  }
  return grid;
}

/** Piece letters (`"IOSZ"`) as piece numbers; anything that is not a piece letter is dropped. */
export function presetTypes(letters: string | null | undefined): number[] {
  return String(letters ?? "")
    .split("")
    .map((c) => PRESET_LETTERS.indexOf(c))
    .filter((t) => t >= 0);
}

/** The preset a saved name belongs to, or `undefined` for a name the player chose. */
export function presetByName(name: unknown): PracticePreset | undefined {
  return typeof name === "string" ? PRACTICE_PRESETS.find((p) => p.name === name) : undefined;
}

/** The category a stored category text belongs to, or `undefined`. */
export function categoryOfStored(stored: unknown): PresetCategory | undefined {
  return (Object.keys(PRESET_CATEGORY_STORED) as PresetCategory[]).find(
    (id) => PRESET_CATEGORY_STORED[id] === stored,
  );
}

/** The part of a saved board that decides whether it is still an unedited preset. */
interface PresetCandidate {
  edited?: boolean;
  preset?: boolean;
  name?: string;
  cols?: number;
  grid?: number[][];
}

/**
 * True for a saved board that is a preset the player has not changed: flagged `preset`, or (for a
 * list saved before the flag existed) carrying a preset's name and its exact grid.
 */
export function isPresetBoard(board: PresetCandidate | null | undefined): boolean {
  if (!board || board.edited) return false;
  if (board.preset === true) return true;
  try {
    const own = presetByName(board.name);
    return (
      !!own && board.cols === 10 && JSON.stringify(board.grid) === JSON.stringify(presetGrid(own))
    );
  } catch {
    return false;
  }
}
