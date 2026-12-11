import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { messages } from "../../apps/web/src/i18n/locales/en";
import { tPlain } from "../../apps/web/src/i18n";
import {
  backendLabel,
  colorThemeLabel,
  finishLabel,
  gestureLabel,
  ghostLabel,
  motionLabel,
  onOff,
  presetLabel,
  shapeLabel,
} from "../../apps/web/src/ui/option-labels";

const web = resolve(__dirname, "../../apps/web/src");

describe("option names", () => {
  it("English reads as the tables did before the string table", () => {
    expect(["rounded", "square", "flat", "circle", "tile"].map(shapeLabel)).toEqual([
      "ROUNDED",
      "SQUARE",
      "FLAT",
      "CIRCLE",
      "TILE",
    ]);
    expect(["matt", "bevel", "glossy", "glassy"].map(finishLabel)).toEqual([
      "MATT",
      "BEVEL",
      "GLOSSY",
      "GLASSY",
    ]);
    expect(["classic", "neon", "pastel", "mono", "lcd"].map(colorThemeLabel)).toEqual([
      "CLASSIC",
      "NEON",
      "PASTEL",
      "MONO",
      "LCD",
    ]);
    expect(
      ["rotateCW", "rotateCCW", "rotate180", "hold", "hard", "soft", "none"].map(gestureLabel),
    ).toEqual(["ROT CW", "ROT CCW", "ROT 180", "HOLD", "HARD", "SOFT", "NONE"]);
    expect(["off", "gray", "color"].map(ghostLabel)).toEqual(["OFF", "GRAY", "COLOR"]);
    expect(["auto", "on", "off"].map(motionLabel)).toEqual(["AUTO", "ON", "OFF"]);
    expect([onOff(true), onOff(false)]).toEqual(["ON", "OFF"]);
  });

  it("a backend's own name is shown as it is; only the words are translated", () => {
    expect(["auto", "server", "supabase", "mqtt"].map(backendLabel)).toEqual([
      "AUTO",
      "SERVER",
      "SUPABASE",
      "MQTT",
    ]);
  });

  it("an unknown name falls back instead of showing a key", () => {
    expect(shapeLabel("hexagon")).toBe("HEXAGON");
    expect(gestureLabel("swirl")).toBe("—");
    expect(gestureLabel(undefined)).toBe("—");
  });
});

describe("key-binding action names", () => {
  const source = readFileSync(resolve(web, "input/bindings.ts"), "utf8");
  const actions = [...source.matchAll(/\{ id: "(\w+)", labelKey: "([\w.]+)"/g)];

  it("every action names its label by a key that is in the table", () => {
    expect(actions.length).toBe(12);
    for (const [, id, key] of actions) {
      expect(key, String(id)).toBe(`action.${id}`);
      expect((key as string) in messages, String(key)).toBe(true);
    }
  });

  it("no action still carries its English label in the code", () => {
    expect(source).not.toMatch(/\{ id: "\w+", label:/);
  });
});

describe("text written by ui/settings.ts", () => {
  const source = readFileSync(resolve(web, "ui/settings.ts"), "utf8");

  it("does not write the main-menu label again (the markup holds its key)", () => {
    expect(source).not.toContain("MAIN MENU");
  });

  it("writes the values of toggles and mode cards through the table", () => {
    for (const word of ['"ON"', '"OFF"', '"CUSTOM"', '"BEST ', "No records yet"])
      expect(source, word).not.toContain(word);
  });
});

describe("handling preset names", () => {
  it("the built-in presets read as they did, a saved preset shows its own name", () => {
    expect(["DEFAULT", "RELAXED", "FAST", "INSTANT"].map(presetLabel)).toEqual([
      "DEFAULT",
      "RELAXED",
      "FAST",
      "INSTANT",
    ]);
    expect(presetLabel("MY SET")).toBe("MY SET");
  });
});

describe("text written by ui/settings-io.ts and core/settings-file.ts", () => {
  /** The code without its comments: a comment may still name what a function does in English. */
  const code = (path: string) =>
    readFileSync(resolve(web, path), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
  const io = code("ui/settings-io.ts");
  const file = code("core/settings-file.ts");
  const confirm = code("ui/confirm.ts");

  it("writes no English sentence or button label of its own any more", () => {
    for (const english of [
      "applied. Press SAVE",
      "built-in preset",
      "reset to defaults",
      "Settings exported",
      "Settings imported",
      "Could not save the imported",
      "could not be read",
      "unknown entries",
      "Delete preset",
      "This cannot be undone",
      "This replaces your saved",
      '"IMPORT"',
      '"DELETE"',
      '"OK"',
      " ms · ARR ",
    ])
      expect(io, english).not.toContain(english);
    for (const english of ["too large", "not a settings file", "newer version", "no settings"])
      expect(file, english).not.toContain(english);
  });

  it("the confirm window's own defaults come from the table", () => {
    expect(confirm).not.toMatch(/"CANCEL"|"OK"/);
  });
});

describe("text written by the install window, the practice position and the touch buttons", () => {
  const code = (path: string) =>
    readFileSync(resolve(web, path), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");

  it("the English reads as the code wrote it before the string table", () => {
    expect(
      tPlain("snapshot.info", {
        blocks: "12",
        size: "10×20",
        hold: "none",
        current: "T",
        next: "S I",
      }),
    ).toBe("12 blocks · 10×20 board · hold: none · current: T · next: S I");
    expect(
      tPlain("snapshot.titleFor", { player: "PLAYER 2", title: tPlain("snapshot.title") }),
    ).toBe("PLAYER 2 · Practice position");
    expect(tPlain("snapshot.withBot", { name: tPlain("snapshot.player", { n: "1" }) })).toBe(
      "PLAYER 1 (BOT)",
    );
    expect(tPlain("snapshot.boardName", { name: "PLAYER 1" })).toBe("REPLAY PLAYER 1");
    expect(messages["install.manualSubtitle"]).toBe(
      "Your browser doesn't offer automatic install here — add it manually:",
    );
    expect(messages["install.androidSteps"]).toBe(
      "1. Tap the browser <b>menu ⋮</b> (top right)<br>2. Tap <b>Install app</b> or <b>Add to Home screen</b><br>3. Confirm — done!",
    );
    expect(tPlain("touch.rotate180")).toBe("180°");
  });

  it("the code holds none of that English any more", () => {
    const guards: Record<string, string[]> = {
      "ui/install.ts": [
        "Safari deletes",
        "Tap the",
        "GOT IT",
        "INSTALL APP",
        "Look for the",
        "offer automatic",
      ],
      "boot/36-install.ts": ['"INSTALL APP"', "Install the app for full screen"],
      "practice/snapshot.ts": [
        "Choose a board",
        "Tap the board",
        "Practice position",
        '"PLAYER "',
        "(BOT)",
        " blocks · ",
        "REPLAY POSITION",
        "From a replay",
        "Press play",
        "no board data",
        "PRACTICE NOW",
        '"ON"',
        '"OFF"',
        ">HOLD<",
        ">CURRENT<",
        ">NEXT<",
      ],
      "boot/16-snapshot.ts": ["SAVED ✓", "Saved to Board Library"],
      "input/touch.ts": [
        "Rotate CCW",
        "Rotate CW",
        "Soft Drop",
        "Hard Drop",
        "Move Left",
        "Move Right",
        "No saved presets",
        "Delete preset",
        '"CCW"',
        '"180°"',
      ],
    };
    for (const [path, words] of Object.entries(guards))
      for (const english of words) expect(code(path), path + ": " + english).not.toContain(english);
  });
});
