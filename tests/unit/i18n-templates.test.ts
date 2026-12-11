import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The menu screens are built from string templates in `ui/screens.ts`. Their text lives in the
 * string table (Phase 10e): an element carries `data-i18n="key"` and starts empty, a tooltip or
 * placeholder is `data-i18n-attr`. This test reads the templates and fails when a visible text or
 * a `title` / `aria-label` / `placeholder` is written into one again.
 *
 * Three kinds of element are allowed to hold their own starting text because code rewrites it
 * while the page runs (and so must set it through `t` itself, see docs/TRANSLATING.md):
 * `.tgl` value buttons (ON, OFF, a cycling choice), `.mc-best` (the best score on a mode card) and
 * `.mc-glyph` (a picture-like mark such as "PR" or "4W").
 */
const CODE_DRIVEN = new Set(["tgl", "mc-best", "mc-glyph"]);
const TRANSLATED_ATTRIBUTES = ["title", "aria-label", "placeholder"];

const source = readFileSync(resolve(__dirname, "../../apps/web/src/ui/screens.ts"), "utf8");

const hasLetters = (text: string): boolean =>
  /[A-Za-z]{2,}/.test(text.replace(/&[a-z#0-9]+;/gi, " "));

interface Finding {
  where: string;
  text: string;
}

/** Finds visible text and translated attributes that are written out in a template. */
function unmarkedText(name: string, template: string): Finding[] {
  const html = template.replace(/\$\{\w+\}/g, "<i></i>");
  const findings: Finding[] = [];
  const stack: { tag: string; classes: string[]; marked: boolean }[] = [];
  const pattern = /<(\/?)([A-Za-z][A-Za-z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)/g;
  for (const match of html.matchAll(pattern)) {
    const [, closing, tag, attributes = "", text] = match;
    if (text !== undefined) {
      const top = stack[stack.length - 1];
      if (top && hasLetters(text) && !top.marked && !top.classes.some((c) => CODE_DRIVEN.has(c)))
        findings.push({ where: `${name} <${top.tag}>`, text: text.trim() });
      continue;
    }
    if (closing) {
      stack.pop();
      continue;
    }
    const classes = (/class="([^"]*)"/.exec(attributes)?.[1] ?? "").split(/\s+/);
    for (const attribute of TRANSLATED_ATTRIBUTES) {
      const value = new RegExp(`\\s${attribute}="([^"]*)"`).exec(attributes)?.[1];
      if (value && hasLetters(value))
        findings.push({ where: `${name} <${tag}> ${attribute}`, text: value });
    }
    const isVoid = /^(input|br|img|hr|meta|link)$/i.test(tag ?? "") || /\/\s*$/.test(attributes);
    if (!isVoid) stack.push({ tag: tag ?? "", classes, marked: /\sdata-i18n=/.test(attributes) });
  }
  return findings;
}

/** Every one-line template constant that holds markup. */
function templates(): Map<string, string> {
  const found = new Map<string, string>();
  for (const match of source.matchAll(/^(?:export )?const (\w+) = `(<.*)`;$/gm))
    found.set(match[1] ?? "", match[2] ?? "");
  return found;
}

describe("menu templates in ui/screens.ts", () => {
  it("finds the eleven templates", () => {
    expect([...templates().keys()].sort()).toEqual(
      [
        "CONTROLS_INNER",
        "MODES_INNER",
        "MP_RULES_HTML",
        "MULTIPLAYER_INNER",
        "OPTIONS_INNER",
        "PRACTICE_INNER",
        "REPLAYS_INNER",
        "SCORES_INNER",
        "TOUCH_LEGEND",
        "VSM_GRID_HTML",
        "VS_INNER",
      ].sort(),
    );
  });

  it("hold no visible text and no tooltip of their own", () => {
    const findings = [...templates()].flatMap(([name, template]) => unmarkedText(name, template));
    expect(findings).toEqual([]);
  });

  it("the check itself sees a text, a tooltip and a placeholder that are written out", () => {
    const found = unmarkedText(
      "T",
      '<div><span class="lb" title="Tip text">LABEL</span><input placeholder="NAME"></div>',
    );
    expect(found.map((f) => f.text)).toEqual(["Tip text", "LABEL", "NAME"]);
  });

  it("lets a marked element and a code-driven button be", () => {
    const found = unmarkedText(
      "T",
      '<div><span data-i18n="a.b"></span><button class="tgl">ON</button><span class="mc-best">BEST —</span></div>',
    );
    expect(found).toEqual([]);
  });
});
