import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * CSS cannot call the string table, so a `content:` that draws a word puts English into every
 * language (`(HOST ONLY)` once did). A `content:` string may hold symbols, never letters: words
 * are handed over from code through a custom property (`content: var(--host-only)`) or an
 * attribute. The audit tool `tests/harness/audit_i18n_text.py` reads the sources and the page,
 * not the stylesheets, so this is where such a string is caught.
 */
const styles = resolve(__dirname, "../../apps/web/src/styles");

describe("the stylesheets", () => {
  it("never draw a word with `content:`", () => {
    const found: string[] = [];
    for (const name of readdirSync(styles).filter((n) => n.endsWith(".css"))) {
      const text = readFileSync(join(styles, name), "utf8");
      for (const m of text.matchAll(/content\s*:\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/g)) {
        if (/\p{L}/u.test(m[1] ?? "")) found.push(`${name}: ${m[0]}`);
      }
    }
    expect(found).toEqual([]);
  });
});
