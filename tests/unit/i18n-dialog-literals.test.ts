import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A dialog, a note, a toast or an announcement must get its words from the string table. This test
 * reads every source file and fails when one of those calls is given a string with letters as its
 * first argument (a `capNote("")` that only clears a note is fine). The audit tool
 * `tests/harness/audit_i18n_text.py` finds text of other kinds; this is the check that cannot be
 * missed in CI for the calls the player sees most.
 */
const src = resolve(__dirname, "../../apps/web/src");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory())
      return ["i18n", "testing"].includes(name) ? [] : sourceFiles(path);
    return path.endsWith(".ts") ? [path] : [];
  });
}

const CALL =
  /\b(askConfirm|showGameAlert|showNote|showEditNote|showToast|toast|announce|capNote|setNote)\(\s*(["'`])((?:(?!\2)[^\\]|\\.)*)\2/g;

describe("dialogs and notes", () => {
  it("are never given a literal text", () => {
    const found: string[] = [];
    for (const path of sourceFiles(src)) {
      const text = readFileSync(path, "utf8");
      for (const match of text.matchAll(CALL)) {
        if (!/[A-Za-z]{2,}/.test((match[3] ?? "").replace(/&[a-z#0-9]+;/gi, " "))) continue;
        const line = text.slice(0, match.index).split("\n").length;
        found.push(
          `${relative(src, path)}:${line} ${match[1]}(${match[2]}${(match[3] ?? "").slice(0, 40)}`,
        );
      }
    }
    expect(found).toEqual([]);
  });
});
