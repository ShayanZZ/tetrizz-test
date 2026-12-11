import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A settings button with the class `dd-trigger` opens a drop-down menu, and the menu's choices come
 * from `choiceMenuFor` (src/ui/choice-menus.ts), which looks at the button's `data-` attribute. A
 * button that has the class but no branch there would do nothing when pressed, so this reads the
 * page's markup and the module as text and pairs them.
 */
const SRC = join(__dirname, "../../apps/web/src");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith(".ts") ? [path] : [];
  });
}

const sources = files(SRC)
  .filter((path) => !path.includes("/i18n/locales/"))
  .map((path) => [path, readFileSync(path, "utf8")] as const);

/** The `data-` attribute (and value, for `data-vtgl`) of every button written with `dd-trigger`. */
function triggerAttributes(): string[] {
  const found = new Set<string>();
  const button = /<button class=\\?"[^"]*\bdd-trigger\b[^"]*"[^>]*>/g;
  for (const [, text] of sources) {
    for (const match of text.matchAll(button)) {
      const attr =
        /data-(blockshape|blockstyle|colortheme|ghost|motion|netbackend|gesture|vtgl)(?:=\\?"([a-zA-Z]+)\\?")?/.exec(
          match[0],
        );
      found.add(
        attr
          ? attr[1] === "vtgl"
            ? `vtgl=${attr[2]}`
            : String(attr[1])
          : `unknown: ${match[0].slice(0, 80)}`,
      );
    }
  }
  return [...found].sort();
}

describe("drop-down menu buttons", () => {
  const menus = readFileSync(join(SRC, "ui/choice-menus.ts"), "utf8");

  it("the page has the menu buttons it should", () => {
    expect(triggerAttributes()).toEqual(
      [
        "blockshape",
        "blockstyle",
        "colortheme",
        "ghost",
        "gesture",
        "motion",
        "netbackend",
        "vtgl=target",
      ].sort(),
    );
  });

  it("every menu button has a list in choice-menus.ts", () => {
    for (const attr of triggerAttributes()) {
      const key = attr.startsWith("vtgl=") ? "vtgl" : attr;
      expect(menus, attr).toContain(`d["${key}"]`);
    }
  });

  it("no setting with three or more choices is still stepped through one press at a time", () => {
    const all = sources.map(([, text]) => text).join("\n");
    for (const gone of ["cycleBlockShape", "cycleBlockStyle", "cycleColorTheme", "cycleGesture"]) {
      expect(all, gone).not.toContain(gone);
    }
  });
});
