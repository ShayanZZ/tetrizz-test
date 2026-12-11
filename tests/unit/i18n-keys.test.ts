import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { messages } from "../../apps/web/src/i18n/locales/en";

const web = resolve(__dirname, "../../apps/web");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "locales" ? [] : sourceFiles(path);
    return path.endsWith(".ts") ? [path] : [];
  });
}

const html = readFileSync(join(web, "index.html"), "utf8");
const files = sourceFiles(join(web, "src"));
const code = files.map((path) => readFileSync(path, "utf8"));
/** Templates written in code carry marks too; the i18n folder only documents them. */
const templates = files
  .filter((path) => !/[\\/]i18n[\\/]/.test(path))
  .map((path) => readFileSync(path, "utf8"));

/** Keys the markup asks for through its data-i18n attributes (in index.html and in templates written in code). */
function keysInMarkup(): string[] {
  const keys: string[] = [];
  for (const text of [html, ...templates]) {
    for (const match of text.matchAll(/data-i18n(?:-words)?="([^"]+)"/g)) keys.push(match[1] ?? "");
    for (const match of text.matchAll(/data-i18n-attr="([^"]+)"/g)) {
      for (const pair of (match[1] ?? "").split(";")) keys.push(pair.split(":")[1] ?? "");
    }
  }
  return keys;
}

/** Keys the code asks for with t("...") or tPlain("..."). */
function keysInCode(): string[] {
  return code.flatMap((text) =>
    [...text.matchAll(/\bt(?:Plain)?\(\s*["'`]([A-Za-z0-9.]+)["'`]/g)].map((m) => m[1] ?? ""),
  );
}

/** Every dotted string literal in the code, for keys that are chosen by a condition (`muted ? "a" : "b"`). */
function dottedLiterals(): Set<string> {
  return new Set(
    code.flatMap((text) =>
      [...text.matchAll(/["']([a-z][A-Za-z0-9]*\.[A-Za-z][A-Za-z0-9]*)["']/g)].map(
        (m) => m[1] ?? "",
      ),
    ),
  );
}

describe("message keys", () => {
  it("every key the markup or the code asks for is in the English table", () => {
    const missing = [...new Set([...keysInMarkup(), ...keysInCode()])].filter(
      (key) => !(key in messages),
    );
    expect(missing).toEqual([]);
  });

  it("every key in the English table is used somewhere", () => {
    const used = new Set([...keysInMarkup(), ...keysInCode(), ...dottedLiterals()]);
    const dead = Object.keys(messages).filter((key) => !used.has(key));
    expect(dead).toEqual([]);
  });

  it("keys are dotted, start with a lower-case group and have no spaces", () => {
    for (const key of Object.keys(messages))
      expect(key).toMatch(/^[a-z][A-Za-z0-9]*\.[A-Za-z][A-Za-z0-9]*$/);
  });

  it("no message is empty", () => {
    for (const [key, text] of Object.entries(messages))
      expect(text.trim().length, key).toBeGreaterThan(0);
  });
});
