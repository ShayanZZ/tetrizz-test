import { describe, expect, it } from "vitest";
import {
  BUILTIN_HANDLING_PRESETS,
  HANDLING_PRESET_MAX,
  activePresetName,
  indexToSdf,
  isReservedName,
  normalizeHandling,
  parseUserPresets,
  removePreset,
  sanitizePresetName,
  sdfToIndex,
  serializeUserPresets,
  upsertPreset,
  type HandlingPreset,
} from "../../apps/web/src/core/handling-presets";
import { readFileSync } from "node:fs";

// config.ts cannot be imported in a unit test (it pulls in the browser UI), so the game's own
// values are read from its source text. This also fails if either one changes without the presets.
const CONFIG_SRC = readFileSync("apps/web/src/core/config.ts", "utf8");
const SDF_OPTS: number[] = JSON.parse(
  (/export const SDF_OPTS = (\[[^\]]*\])/.exec(CONFIG_SRC)?.[1] ?? "[]").replace(
    /Infinity/g,
    "1e999",
  ),
);
const DEFAULTS = {
  das: Number(/export const DEFAULTS = \{[^}]*\bdas: (\d+)/.exec(CONFIG_SRC)?.[1]),
  arr: Number(/export const DEFAULTS = \{[^}]*\barr: (\d+)/.exec(CONFIG_SRC)?.[1]),
  sdf: Number(/export const DEFAULTS = \{[^}]*\bsdf: (\d+)/.exec(CONFIG_SRC)?.[1]),
};

const mk = (name: string, das = 120, arr = 20, sdf: number | null = 5): HandlingPreset => ({
  name,
  das,
  arr,
  sdf,
});

describe("handling presets: the game values the tests rely on", () => {
  it("were read from config.ts", () => {
    expect(SDF_OPTS.length).toBeGreaterThan(3);
    expect(SDF_OPTS[SDF_OPTS.length - 1]).toBe(Infinity);
    expect(DEFAULTS.das).toBeGreaterThan(0);
    expect(DEFAULTS.sdf).toBeLessThan(SDF_OPTS.length);
  });
});

describe("handling presets: built-ins", () => {
  it("DEFAULT matches the game's own defaults", () => {
    const d = BUILTIN_HANDLING_PRESETS.find((p) => p.name === "DEFAULT");
    expect(d).toEqual({
      name: "DEFAULT",
      das: DEFAULTS.das,
      arr: DEFAULTS.arr,
      sdf: indexToSdf(DEFAULTS.sdf, SDF_OPTS),
    });
  });

  it("every built-in is a valid set of values with a unique, clean name", () => {
    const names = BUILTIN_HANDLING_PRESETS.map((p) => p.name);
    expect(new Set(names).size).toBe(names.length);
    for (const p of BUILTIN_HANDLING_PRESETS) {
      expect(sanitizePresetName(p.name)).toBe(p.name);
      expect(normalizeHandling(p, SDF_OPTS)).toEqual({ das: p.das, arr: p.arr, sdf: p.sdf });
    }
  });
});

describe("handling presets: SDF mapping", () => {
  it("maps factors and the instant option both ways", () => {
    expect(sdfToIndex(4, SDF_OPTS)).toBe(3);
    expect(sdfToIndex(null, SDF_OPTS)).toBe(SDF_OPTS.length - 1);
    expect(sdfToIndex(99, SDF_OPTS)).toBe(-1);
    expect(indexToSdf(3, SDF_OPTS)).toBe(4);
    expect(indexToSdf(SDF_OPTS.length - 1, SDF_OPTS)).toBeNull();
    expect(indexToSdf(-1, SDF_OPTS)).toBeNull();
  });
});

describe("handling presets: names", () => {
  it("upper-cases, strips odd characters, collapses spaces and cuts to 14", () => {
    expect(sanitizePresetName("  my  <b>fast</b> set! ")).toBe("MY BFASTB SET");
    expect(sanitizePresetName("abcdefghijklmnopqrstuvwxyz")).toBe("ABCDEFGHIJKLMN");
    expect(sanitizePresetName(null)).toBe("");
    expect(sanitizePresetName(42)).toBe("42");
  });

  it("reserves the built-in names", () => {
    expect(isReservedName("FAST")).toBe(true);
    expect(isReservedName("MINE")).toBe(false);
  });
});

describe("handling presets: normalizeHandling", () => {
  it("clamps DAS and ARR", () => {
    expect(normalizeHandling({ das: -5, arr: 9999, sdf: 4 }, SDF_OPTS)).toEqual({
      das: 0,
      arr: 500,
      sdf: 4,
    });
    expect(normalizeHandling({ das: 1000.6, arr: -3, sdf: null }, SDF_OPTS)).toEqual({
      das: 1000,
      arr: 0,
      sdf: null,
    });
  });

  it("rejects anything that is not a full, known set", () => {
    expect(normalizeHandling(null, SDF_OPTS)).toBeNull();
    expect(normalizeHandling("x", SDF_OPTS)).toBeNull();
    expect(normalizeHandling({ das: "100", arr: 10, sdf: 4 }, SDF_OPTS)).toBeNull();
    expect(normalizeHandling({ das: 100, arr: NaN, sdf: 4 }, SDF_OPTS)).toBeNull();
    expect(normalizeHandling({ das: 100, arr: 10, sdf: 7.5 }, SDF_OPTS)).toBeNull();
    expect(normalizeHandling({ das: 100, arr: 10 }, SDF_OPTS)).toBeNull();
  });
});

describe("handling presets: saved list", () => {
  it("round-trips through JSON", () => {
    const list = [mk("A"), mk("B", 100, 0, null)];
    expect(parseUserPresets(serializeUserPresets(list), SDF_OPTS)).toEqual(list);
  });

  it("survives damaged values", () => {
    expect(parseUserPresets(null, SDF_OPTS)).toEqual([]);
    expect(parseUserPresets("{not json", SDF_OPTS)).toEqual([]);
    expect(parseUserPresets('{"a":1}', SDF_OPTS)).toEqual([]);
    expect(parseUserPresets('[1,null,{},{"name":""}]', SDF_OPTS)).toEqual([]);
  });

  it("drops built-in names, repeats and entries past the maximum, and cleans names", () => {
    const raw = JSON.stringify([
      mk("FAST"),
      mk("mine"),
      mk("MINE", 200, 40, 2),
      ...Array.from({ length: 30 }, (_, i) => mk("P" + i)),
    ]);
    const out = parseUserPresets(raw, SDF_OPTS);
    expect(out[0]).toEqual(mk("MINE"));
    expect(out.length).toBe(HANDLING_PRESET_MAX);
    expect(out.some((p) => p.name === "FAST")).toBe(false);
  });
});

describe("handling presets: editing the list", () => {
  it("adds, updates in place, and refuses reserved names or a full list", () => {
    let r = upsertPreset([], mk("A"));
    expect(r.status).toBe("added");
    r = upsertPreset(r.list, mk("A", 200, 5, 2));
    expect(r.status).toBe("updated");
    expect(r.list).toEqual([mk("A", 200, 5, 2)]);
    expect(upsertPreset(r.list, mk("INSTANT")).status).toBe("reserved");
    const full = Array.from({ length: HANDLING_PRESET_MAX }, (_, i) => mk("P" + i));
    expect(upsertPreset(full, mk("NEW")).status).toBe("full");
    expect(upsertPreset(full, mk("P3", 99, 9, 1)).status).toBe("updated");
  });

  it("does not change the list it was given", () => {
    const list = [mk("A")];
    upsertPreset(list, mk("B"));
    upsertPreset(list, mk("A", 77, 7, 1));
    removePreset(list, "A");
    expect(list).toEqual([mk("A")]);
  });

  it("removes by name", () => {
    expect(removePreset([mk("A"), mk("B")], "A")).toEqual([mk("B")]);
    expect(removePreset([mk("A")], "Z")).toEqual([mk("A")]);
  });
});

describe("handling presets: which one is active", () => {
  it("matches built-ins first, then saved ones, else null", () => {
    expect(activePresetName([], { das: 110, arr: 10, sdf: 6 })).toBe("FAST");
    expect(activePresetName([mk("MINE", 120, 20, 5)], { das: 120, arr: 20, sdf: 5 })).toBe("MINE");
    expect(activePresetName([mk("MINE", 150, 30, 4)], { das: 150, arr: 30, sdf: 4 })).toBe(
      "DEFAULT",
    );
    expect(activePresetName([], { das: 121, arr: 20, sdf: 5 })).toBeNull();
  });
});
