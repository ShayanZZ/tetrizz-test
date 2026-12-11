import { describe, expect, it } from "vitest";
import {
  SETTINGS_FILE_KEYS,
  SETTINGS_FILE_MAX_BYTES,
  SETTINGS_FILE_VERSION,
  SETTINGS_GROUPS,
  buildSettingsFile,
  groupsPresent,
  parseSettingsFile,
  settingsFileErrorKey,
} from "../../apps/web/src/core/settings-file";
import { STORAGE_KEYS } from "../../apps/web/src/core/storage";
import { messages } from "../../apps/web/src/i18n/locales/en";

const NEVER = [
  "tetris_pkey",
  "tetris_username",
  "tetris_scores",
  "tetris_replays",
  "tetris_practice",
  "tetris_session",
  "tetris_lastroom",
  "tetris_olself",
  "tetris_schema",
  "tetris_telemetry",
  "tetris_telemetry_todo",
];

const file = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    app: "TetriZZ",
    kind: "settings",
    version: SETTINGS_FILE_VERSION,
    exported: "2026-11-23T10:00:00.000Z",
    settings: { tetris_das: "120", tetris_arr: "10" },
    ...over,
  });

describe("settings file: allowlist", () => {
  it("only names keys the game stores", () => {
    for (const k of SETTINGS_FILE_KEYS) expect(STORAGE_KEYS).toContain(k);
  });

  it("never includes data, secrets or the player name", () => {
    for (const k of NEVER) expect(SETTINGS_FILE_KEYS).not.toContain(k);
  });

  it("has no repeated key", () => {
    expect(new Set(SETTINGS_FILE_KEYS).size).toBe(SETTINGS_FILE_KEYS.length);
  });
});

describe("settings file: building", () => {
  it("writes only saved allowlisted values", () => {
    const store: Record<string, string> = {
      tetris_das: "130",
      tetris_pkey: "secret",
      tetris_scores: "[1]",
      tetris_vol: "40",
    };
    const f = buildSettingsFile((k) => store[k] ?? null, new Date("2026-11-23T10:00:00Z"));
    expect(f).toEqual({
      app: "TetriZZ",
      kind: "settings",
      version: SETTINGS_FILE_VERSION,
      exported: "2026-11-23T10:00:00.000Z",
      settings: { tetris_das: "130", tetris_vol: "40" },
    });
  });

  it("an empty store gives an empty settings object", () => {
    expect(buildSettingsFile(() => null).settings).toEqual({});
  });
});

describe("settings file: parsing", () => {
  it("accepts a good file and reports the groups it covers", () => {
    const r = parseSettingsFile(file());
    expect(r).toEqual({
      ok: true,
      entries: { tetris_das: "120", tetris_arr: "10" },
      skipped: 0,
      groups: ["settingsFile.groupHandling"],
    });
  });

  it("round-trips what it builds", () => {
    const f = buildSettingsFile((k) => (k === "tetris_vol" ? "55" : null));
    const r = parseSettingsFile(JSON.stringify(f));
    expect(r.ok && r.entries).toEqual({ tetris_vol: "55" });
  });

  it("drops keys outside the allowlist and values that are not text, and counts them", () => {
    const r = parseSettingsFile(
      file({
        settings: {
          tetris_das: "120",
          tetris_pkey: "x",
          tetris_scores: "[]",
          tetris_vol: 50,
          tetris_arr: "x".repeat(70000),
        },
      }),
    );
    expect(r).toEqual({
      ok: true,
      entries: { tetris_das: "120" },
      skipped: 4,
      groups: ["settingsFile.groupHandling"],
    });
  });

  it("refuses with a clear reason", () => {
    const err = (t: string) => {
      const r = parseSettingsFile(t);
      return r.ok ? null : r.error;
    };
    expect(err("x".repeat(SETTINGS_FILE_MAX_BYTES + 1))).toBe("too-large");
    expect(err("not json")).toBe("not-json");
    expect(err("[]")).toBe("wrong-file");
    expect(err("null")).toBe("wrong-file");
    expect(err(file({ app: "Other" }))).toBe("wrong-file");
    expect(err(file({ kind: "boards" }))).toBe("wrong-file");
    expect(err(file({ version: "1" }))).toBe("wrong-file");
    expect(err(file({ version: 0 }))).toBe("wrong-file");
    expect(err(file({ settings: [] }))).toBe("wrong-file");
    expect(err(file({ settings: null }))).toBe("wrong-file");
    expect(err(file({ version: SETTINGS_FILE_VERSION + 1 }))).toBe("newer-version");
    expect(err(file({ settings: {} }))).toBe("no-settings");
    expect(err(file({ settings: { tetris_pkey: "x" } }))).toBe("no-settings");
  });

  it("has wording for every failure, each its own key in the English table", () => {
    const keys = (
      ["too-large", "not-json", "wrong-file", "newer-version", "no-settings"] as const
    ).map(settingsFileErrorKey);
    expect(new Set(keys).size).toBe(5);
    for (const key of keys) expect(messages[key].length).toBeGreaterThan(10);
  });

  it("is not fooled by prototype keys", () => {
    const r = parseSettingsFile(
      '{"app":"TetriZZ","kind":"settings","version":1,"settings":{"__proto__":"x","tetris_das":"100"}}',
    );
    expect(r.ok && Object.keys(r.entries)).toEqual(["tetris_das"]);
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });
});

describe("settings file: groups", () => {
  it("lists groups in display order", () => {
    expect(groupsPresent({ tetris_bindings: "{}", tetris_vol: "1", tetris_das: "1" })).toEqual([
      "settingsFile.groupHandling",
      "settingsFile.groupAudio",
      "settingsFile.groupControls",
    ]);
    expect(groupsPresent({})).toEqual([]);
  });

  it("names every group by a key in the English table, in the words the confirm used", () => {
    expect(SETTINGS_GROUPS.map((g) => messages[g.labelKey])).toEqual([
      "handling",
      "audio",
      "effects and display",
      "motion",
      "online server",
      "controls",
      "touch controls",
    ]);
  });
});
