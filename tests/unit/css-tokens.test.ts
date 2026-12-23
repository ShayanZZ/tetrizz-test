/**
 * The stylesheet's design tokens: a value that has a token is read through it, and no custom property is
 * declared that nothing reads.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const source = join(__dirname, "..", "..", "apps", "web", "src");
const styles = join(source, "styles");
const TOKENS = "00-tokens.css";

const read = (file: string) => readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const squash = (css: string) => css.replace(/\s+/g, " ").toLowerCase();
const sheets = readdirSync(styles)
  .filter((name) => name.endsWith(".css"))
  .map((name) => ({ name, css: read(join(styles, name)) }));
/** `@property` and `@font-face` take literal values only. */
const rules = sheets
  .filter((s) => s.name !== TOKENS)
  .map((s) => ({ ...s, css: squash(s.css.replace(/@(property|font-face)[^{]*\{[^}]*\}/g, "")) }));
const tokens = [...read(join(styles, TOKENS)).matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => ({
  name: m[1]!,
  value: squash(m[2]!),
}));
const script = readdirSync(source, { recursive: true, encoding: "utf8" })
  .filter((name) => name.endsWith(".ts"))
  .map((name) => readFileSync(join(source, name), "utf8"))
  .join("\n");

describe("design tokens", () => {
  it("are all read by some rule", () => {
    expect(tokens.length).toBeGreaterThan(0);
    const unread = tokens.filter(
      (t) => !rules.some((s) => s.css.includes(`var(${t.name.toLowerCase()})`)),
    );
    expect(unread.map((t) => t.name)).toEqual([]);
  });

  it("are not written out again as values", () => {
    const repeats = tokens.flatMap((t) => {
      // A size is only a repeat where it rounds a corner; colours and font stacks are repeats anywhere.
      const escaped = t.value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const literal = t.name.startsWith("--radius-")
        ? new RegExp(`border-radius: ?${escaped} ?(!important ?)?[;}]`)
        : new RegExp(`${escaped}(?![0-9a-f])`);
      return rules
        .filter((s) => literal.test(s.css))
        .map((s) => `${s.name}: ${t.value} is ${t.name}`);
    });
    expect(repeats).toEqual([]);
  });

  it("and every other custom property are read somewhere", () => {
    const all = sheets.map((s) => s.css).join("\n");
    const declared = new Set(
      [...all.matchAll(/(?:^|[{;]|@property)\s*(--[\w-]+)/gm)].map((m) => m[1]!),
    );
    const unread = [...declared].filter(
      (name) => !new RegExp(`var\\(\\s*${name}(?![\\w-])`).test(all) && !script.includes(name),
    );
    expect(unread).toEqual([]);
  });
});
