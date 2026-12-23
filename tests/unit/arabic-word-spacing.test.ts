import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ARABIC_SCRIPT_LANGUAGES,
  ARABIC_SPACE_EM,
  arabicSpaceFix,
  usesArabicScript,
} from "../../apps/web/src/core/i18n";

/**
 * The word gap of Persian and the other Arabic-script languages. The amount is
 * measured in the page (`ui/arabic-space.ts`); these tests pin the arithmetic, the list of
 * languages that the stylesheet and the code both name, and the rule that every stylesheet rule
 * which picks Chakra Petch is set back to no change (its space is already as wide as Vazirmatn's).
 */
const styles = resolve(__dirname, "../../apps/web/src/styles");
const WORD_SPACING_FILE = "33-arabic-word-spacing.css";

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

/** Splits a selector list at the commas that are not inside parentheses or brackets. */
function splitSelectors(list: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of list) {
    if (ch === "(" || ch === "[") depth++;
    if (ch === ")" || ch === "]") depth--;
    if (ch === "," && depth === 0) {
      parts.push(current);
      current = "";
    } else current += ch;
  }
  parts.push(current);
  return parts.map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
}

/** The selectors of every rule outside the new file that picks Chakra Petch as its font. */
function chakraSelectors(): string[] {
  const found: string[] = [];
  for (const name of readdirSync(styles).filter((n) => n.endsWith(".css"))) {
    if (name === WORD_SPACING_FILE || name.startsWith("31-") || name === "main.css") continue;
    const css = stripComments(readFileSync(join(styles, name), "utf8"));
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const declarations = m[2] ?? "";
      if (
        /(?:^|;|\s)font(?:-family)?\s*:[^;]*(?:Chakra Petch|var\(--font-display\))/.test(
          declarations,
        )
      ) {
        found.push(...splitSelectors(m[1] ?? ""));
      }
    }
  }
  return found;
}

describe("the Arabic-script word gap", () => {
  it("is the width of a Vazirmatn space less the page font's, and never widens the gap", () => {
    expect(ARABIC_SPACE_EM).toBe(0.269);
    expect(arabicSpaceFix(0.6)).toBe(-0.331); // IBM Plex Mono
    expect(arabicSpaceFix(0.602)).toBe(-0.333); // DejaVu Sans Mono
    expect(arabicSpaceFix(0.55)).toBe(-0.281); // Consolas
    expect(arabicSpaceFix(0.269)).toBe(0);
    expect(arabicSpaceFix(0.25)).toBe(0); // a serif fallback: leave it alone
  });

  it("is 0 when the measure is unusable", () => {
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY])
      expect(arabicSpaceFix(bad)).toBe(0);
  });

  it("knows the languages that use the Arabic-script font, with or without a region", () => {
    for (const tag of ["fa", "fa-IR", "AR", "ar-EG", "ur", "ckb"])
      expect(usesArabicScript(tag)).toBe(true);
    for (const tag of ["en", "en-US", "de", "he", "fas", "", "farsi"])
      expect(usesArabicScript(tag)).toBe(false);
  });

  it("names the same languages in the code and in the stylesheet", () => {
    const css = stripComments(readFileSync(join(styles, WORD_SPACING_FILE), "utf8"));
    const rule = /:root:is\(([^)]*(?:\([^)]*\)[^)]*)*)\)\s*\*\s*\{/.exec(css);
    expect(rule).not.toBeNull();
    const inCss = [...(rule?.[1] ?? "").matchAll(/:lang\(([a-z-]+)\)/g)].map((m) => m[1]);
    expect(inCss).toEqual([...ARABIC_SCRIPT_LANGUAGES]);
  });

  it("is applied to every element and takes its amount from the measured property", () => {
    const css = stripComments(readFileSync(join(styles, WORD_SPACING_FILE), "utf8"));
    expect(css).toMatch(/\*\s*\{\s*word-spacing:\s*var\(--arabic-space-fix,\s*0px\);?\s*\}/);
  });

  it("sets the property back to 0px on every rule that picks Chakra Petch, and on inline styles that name it", () => {
    const css = stripComments(readFileSync(join(styles, WORD_SPACING_FILE), "utf8"));
    const reset = /\)\s+:is\(([\s\S]*?)\)\s*\{\s*--arabic-space-fix:\s*0px;?\s*\}/.exec(css);
    expect(reset).not.toBeNull();
    const listed = splitSelectors(reset?.[1] ?? "");
    expect(listed).toContain('[style*="Chakra Petch"]');
    const wanted = [...new Set(chakraSelectors())];
    expect(wanted.length).toBeGreaterThan(40); // the parser found the rules
    expect(wanted.filter((s) => !listed.includes(s))).toEqual([]); // a new Chakra rule needs a line here
    expect(listed.filter((s) => s !== '[style*="Chakra Petch"]' && !wanted.includes(s))).toEqual(
      [],
    ); // no dead line
  });
});
