import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { pseudoMessage } from "../../apps/web/src/core/i18n";
import { messages } from "../../apps/web/src/i18n/locales/en";
import { tPlain, useMessagesForTest } from "../../apps/web/src/i18n";
import {
  actionSubText,
  clearWordText,
  perfectClearText,
  spinLabelText,
} from "../../apps/web/src/game/action-labels";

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

describe("the names of a clear", () => {
  it("read in English as the code wrote them before the string table", () => {
    expect([1, 2, 3, 4].map(clearWordText)).toEqual(["SINGLE", "DOUBLE", "TRIPLE", "TETRIS"]);
    expect(clearWordText(0)).toBe("");
    expect(clearWordText(5)).toBe("");
    expect(spinLabelText("T", false, 0)).toBe("T-SPIN");
    expect(spinLabelText("T", true, 0)).toBe("T-SPIN MINI");
    expect(spinLabelText("T", true, 1)).toBe("T-SPIN MINI SINGLE");
    expect(spinLabelText("S", false, 1)).toBe("S-SPIN SINGLE");
    expect(spinLabelText("Z", false, 2)).toBe("Z-SPIN DOUBLE");
    expect(spinLabelText("L", false, 3)).toBe("L-SPIN TRIPLE");
    // four rows with a spin are named as three, as before
    expect(spinLabelText("I", false, 4)).toBe("I-SPIN TRIPLE");
  });

  it("are written in the language showing now, and English comes back", () => {
    useMessagesForTest(pseudoTable());
    for (const word of [1, 2, 3, 4].map(clearWordText)) {
      expect(word).not.toMatch(/^(SINGLE|DOUBLE|TRIPLE|TETRIS)$/);
    }
    const spin = spinLabelText("T", true, 1);
    expect(spin).not.toBe("T-SPIN MINI SINGLE");
    // the piece letter is a name, not a word, and survives
    expect(spin).toContain("T");
    useMessagesForTest(null);
    expect(spinLabelText("T", true, 1)).toBe("T-SPIN MINI SINGLE");
  });
});

describe("the line under an action name", () => {
  it("reads in English as the code wrote it before the string table", () => {
    expect(actionSubText(800, null, null)).toBe("+800");
    expect(actionSubText(800, 2, null)).toBe("+800 · B2B ×2");
    expect(actionSubText(100, null, 3)).toBe("+100 · COMBO ×3");
    expect(actionSubText(1200, 3, 5)).toBe("+1200 · B2B ×3 · COMBO ×5");
  });

  it("keeps the numbers and changes the words in the test language", () => {
    useMessagesForTest(pseudoTable());
    const line = actionSubText(1200, 3, 5);
    expect(line).toContain("+1200");
    expect(line).not.toContain("B2B");
    expect(line).not.toContain("COMBO");
    expect(line).toContain("3");
    expect(line).toContain("5");
  });

  it("has the two forms of the PERFECT CLEAR banner", () => {
    expect(perfectClearText(false)).toBe("PERFECT CLEAR");
    expect(perfectClearText(true)).toBe("PERFECT\nCLEAR");
    useMessagesForTest(pseudoTable());
    expect(perfectClearText(false)).not.toBe("PERFECT CLEAR");
    expect(perfectClearText(true)).toContain("\n");
  });
});

describe("the result screen and the leave windows", () => {
  const KEYS = [
    "clear.single",
    "clear.double",
    "clear.triple",
    "clear.tetris",
    "clear.spin",
    "clear.spinMini",
    "clear.spinLines",
    "chip.b2b",
    "chip.combo",
    "banner.perfectClear",
    "banner.perfectClearTall",
    "over.clear",
    "over.timesUp",
    "over.newBest",
    "over.practiceNoRecords",
    "over.versusNoRecords",
    "confirm.leaveRoom",
    "confirm.leave",
    "options.unsaved",
    "options.saveExit",
    "options.discard",
    "options.keepEditing",
  ] as const;

  it("has the English as the code wrote it before the string table", () => {
    expect(messages["over.clear"]).toBe("CLEAR!");
    expect(messages["over.timesUp"]).toBe("TIME'S UP!");
    expect(messages["over.title"]).toBe("GAME OVER");
    expect(messages["over.newBest"]).toBe("NEW BEST");
    expect(messages["over.practiceNoRecords"]).toBe("PRACTICE · NO RECORDS");
    expect(messages["over.versusNoRecords"]).toBe("VERSUS · NO RECORDS");
    expect(messages["modes.best"]).toBe("BEST {value}");
    expect(messages["modes.bestNone"]).toBe("BEST —");
    expect(messages["confirm.leaveRoom"]).toBe("Leave this room and return to menu?");
    expect(messages["confirm.leave"]).toBe("LEAVE");
    expect(messages["options.unsaved"]).toBe(
      "You have <b>unsaved changes</b> in Options.<br>Save them before leaving?",
    );
    expect(messages["options.saveExit"]).toBe("SAVE & EXIT");
    expect(messages["options.discard"]).toBe("DISCARD");
    expect(messages["options.keepEditing"]).toBe("KEEP EDITING");
  });

  it("changes every one of these texts in the test language", () => {
    useMessagesForTest(pseudoTable());
    for (const key of KEYS) {
      expect(tPlain(key, { n: "2", piece: "T", spin: "x", lines: "y" }), key).not.toBe(
        pseudoMessage("").length ? messages[key] : "",
      );
    }
  });

  it("is not written into the files any more", () => {
    const files = [
      "game/game.ts",
      "render/render.ts",
      "versus/stations.ts",
      "versus/garbage.ts",
      "bot/bot-control.ts",
    ];
    const old = [
      '"PERFECT CLEAR"',
      '"B2B ×',
      '"COMBO ×',
      '"GAME OVER"',
      '"CLEAR!"',
      '"TIME\'S UP!"',
      "NEW BEST",
      "NO RECORDS",
      "SAVE & EXIT",
      "KEEP EDITING",
      '"DISCARD"',
      '"-SPIN"',
      '"SINGLE"',
      '"TETRIS"',
      "Leave this room",
      "unsaved changes",
    ];
    for (const file of files) {
      const code = readFileSync(resolve(web, file), "utf8");
      for (const text of old) expect(code.includes(text), `${file}: ${text}`).toBe(false);
    }
  });
});
