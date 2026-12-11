import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { pseudoMessage } from "../../apps/web/src/core/i18n";
import { messages } from "../../apps/web/src/i18n/locales/en";
import { useMessagesForTest } from "../../apps/web/src/i18n";
import {
  replayDeleteConfirmHtml,
  replayDeleteOkLabel,
  replayEmptyHtml,
  replayListFullHtml,
  replayModeName,
  replayNameLabelAttr,
  replayPlayHtml,
  replayProblemHtml,
  replayRenamePromptHtml,
  replayRoundsText,
  replaySaveOkLabel,
  replaySaveReplayLabel,
  replayStorageFullText,
  replayTipAttr,
  replayTitleText,
  replayWatchOnlyLabel,
  type ReplayFileProblem,
} from "../../apps/web/src/replay/replay-labels";

const web = resolve(__dirname, "../../apps/web/src");

function pseudoTable(): Record<string, string> {
  return Object.fromEntries(Object.entries(messages).map(([k, v]) => [k, pseudoMessage(v)]));
}

beforeAll(() => {
  vi.stubGlobal("document", { documentElement: {}, querySelectorAll: () => [] });
});
afterAll(() => {
  vi.unstubAllGlobals();
});
afterEach(() => useMessagesForTest(null));

const bots = (n: number) => Array.from({ length: n }, () => ({ bot: 1 }));

describe("the title of a saved replay", () => {
  it("reads in English as the code wrote it before the string table", () => {
    expect(replayTitleText({ mode: "sprint", modeName: "SPRINT" })).toBe("SINGLE · SPRINT");
    expect(replayTitleText({ mode: "wide", modeName: "4 WIDE" })).toBe("SINGLE · 4 WIDE");
    expect(replayTitleText({ mode: "practice", modeName: "PRACTICE" })).toBe("SINGLE · PRACTICE");
    expect(replayTitleText({ multi: 1, submode: "battle", modeName: "BATTLE", players: 2 })).toBe(
      "MULTIPLAYER · LOCAL · BATTLE · 2P",
    );
    expect(
      replayTitleText({
        multi: 1,
        online: 1,
        submode: "wide",
        modeName: "4 WIDE",
        players: 4,
        stations: [{ bot: 0 }, ...bots(1)],
      }),
    ).toBe("MULTIPLAYER · ONLINE · 4 WIDE · 4P · 1 BOT");
    expect(
      replayTitleText({
        multi: 1,
        submode: "ultra",
        modeName: "ULTRA",
        players: 4,
        stations: bots(3),
      }),
    ).toBe("MULTIPLAYER · LOCAL · ULTRA · 4P · 3 BOTS");
  });

  it("falls back the way the code did when a field is missing", () => {
    expect(replayTitleText(undefined)).toBe("SINGLE · ");
    expect(replayTitleText(null)).toBe("SINGLE · ");
    expect(replayTitleText({ multi: 1 })).toBe("MULTIPLAYER · LOCAL · BATTLE · 2P");
    expect(replayTitleText({ mode: "marathon" })).toBe("SINGLE · MARATHON");
    expect(replayTitleText({ mode: "marathon", modeName: "MARATHON X" })).toBe(
      "SINGLE · MARATHON X",
    );
    expect(replayTitleText({ multi: 1, submode: "chaos", modeName: "CHAOS" })).toBe(
      "MULTIPLAYER · LOCAL · CHAOS · 2P",
    );
  });

  it("names a mode it knows by its id, and keeps the stored name for one it does not", () => {
    expect(replayModeName({ mode: "endless", modeName: "something else" }, false)).toBe("ENDLESS");
    expect(replayModeName({ submode: "battle" }, true)).toBe("BATTLE");
    expect(replayModeName({ mode: "unheard", modeName: "KEPT" }, false)).toBe("KEPT");
    // ids that exist on every object must not be taken for modes
    expect(replayModeName({ mode: "constructor", modeName: "KEPT" }, false)).toBe("KEPT");
    expect(replayModeName({ mode: "toString" }, false)).toBe("TOSTRING");
    expect(replayModeName({ submode: "__proto__" }, true)).toBe("BATTLE");
  });

  it("changes with the language and English comes back", () => {
    useMessagesForTest(pseudoTable());
    const single = replayTitleText({ mode: "sprint", modeName: "SPRINT" });
    expect(single).not.toBe("SINGLE · SPRINT");
    const multi = replayTitleText({
      multi: 1,
      online: 1,
      submode: "wide",
      modeName: "4 WIDE",
      players: 4,
      stations: bots(2),
    });
    expect(multi).not.toBe("MULTIPLAYER · ONLINE · 4 WIDE · 4P · 2 BOTS");
    // the numbers stay
    expect(multi).toContain("4");
    expect(multi).toContain("2");
    // a mode the page does not know keeps the name stored with the replay
    expect(replayTitleText({ mode: "unheard", modeName: "KEPT" })).toContain("KEPT");
    useMessagesForTest(null);
    expect(replayTitleText({ mode: "sprint" })).toBe("SINGLE · SPRINT");
  });

  it("changes the name of a known mode in the language, not the one stored", () => {
    useMessagesForTest({ ...messages, "common.sprint": "SPRINTO" });
    expect(replayTitleText({ mode: "sprint", modeName: "SPRINT" })).toBe("SINGLE · SPRINTO");
  });
});

describe("the list and its windows", () => {
  it("count rounds with the language's plural rule", () => {
    expect(replayRoundsText(1)).toBe("1 ROUND");
    expect(replayRoundsText(2)).toBe("2 ROUNDS");
    expect(replayRoundsText(12)).toBe("12 ROUNDS");
    // 0 reads "0 ROUNDS" now (the code wrote "0 ROUND"); only a hand-made file has no round
    expect(replayRoundsText(0)).toBe("0 ROUNDS");
  });

  it("read in English as the code wrote them before the string table", () => {
    expect(replayEmptyHtml()).toBe("No saved replays yet. Finish a game and tap SAVE REPLAY.");
    expect(replayListFullHtml(12, "SINGLE · SPRINT")).toBe(
      "The replay list is full (12 saved).<br>Saving this one deletes the oldest: <b>SINGLE · SPRINT</b>.",
    );
    expect(replayPlayHtml()).toBe("PLAY");
    expect(replayTipAttr("rename")).toBe("Rename");
    expect(replayTipAttr("download")).toBe("Download");
    expect(replayTipAttr("delete")).toBe("Delete");
    expect(replaySaveReplayLabel(false)).toBe("SAVE REPLAY");
    expect(replaySaveReplayLabel(true)).toBe("SAVED ✓");
    expect(replaySaveOkLabel()).toBe("SAVE");
    expect(replayWatchOnlyLabel()).toBe("WATCH ONLY");
    expect(replayDeleteOkLabel()).toBe("DELETE");
    expect(replayDeleteConfirmHtml()).toBe("Delete this <b>replay</b>?");
    expect(replayRenamePromptHtml()).toBe("Rename this replay:");
    expect(replayNameLabelAttr()).toBe("Replay name");
    expect(replayStorageFullText()).toBe(
      "Storage is nearly full: the oldest replay was removed to make room.",
    );
  });

  it("name the oldest replay without letting it write markup", () => {
    expect(replayListFullHtml(12, "<img src=x onerror=alert(1)>")).toBe(
      "The replay list is full (12 saved).<br>Saving this one deletes the oldest: <b>&lt;img src=x onerror=alert(1)&gt;</b>.",
    );
    expect(replayListFullHtml(12, 'a"b&c')).toContain("<b>a&quot;b&amp;c</b>");
  });

  it("escape a tooltip and the name label for a quoted attribute", () => {
    useMessagesForTest({
      ...messages,
      "replay.rename": 'Re"name',
      "replay.nameLabel": "Name & more",
    });
    expect(replayTipAttr("rename")).toBe("Re&quot;name");
    expect(replayNameLabelAttr()).toBe("Name &amp; more");
  });

  it("have a message for each way a file can fail, as before", () => {
    const english: Record<ReplayFileProblem, string> = {
      exportFailed: "Could not export the replay.",
      noDecompress: "This replay is compressed and this browser can't open it.",
      invalidFile: "Invalid replay file.",
      parseFailed: "Failed to parse replay file.",
    };
    for (const [problem, text] of Object.entries(english))
      expect(replayProblemHtml(problem as ReplayFileProblem), problem).toBe(text);
  });

  it("change in the test language, keep the numbers and the name, and English comes back", () => {
    useMessagesForTest(pseudoTable());
    expect(replayRoundsText(3)).not.toBe("3 ROUNDS");
    expect(replayRoundsText(3)).toContain("3");
    expect(replayEmptyHtml()).not.toBe("No saved replays yet. Finish a game and tap SAVE REPLAY.");
    const full = replayListFullHtml(12, "MY RUN");
    expect(full).not.toContain("The replay list is full");
    expect(full).toContain("12");
    expect(full).toContain("MY RUN");
    for (const [label, english] of [
      [replayPlayHtml(), "PLAY"],
      [replayTipAttr("rename"), "Rename"],
      [replayTipAttr("download"), "Download"],
      [replayTipAttr("delete"), "Delete"],
      [replaySaveReplayLabel(true), "SAVED ✓"],
      [replaySaveOkLabel(), "SAVE"],
      [replayWatchOnlyLabel(), "WATCH ONLY"],
      [replayDeleteConfirmHtml(), "Delete this <b>replay</b>?"],
      [replayRenamePromptHtml(), "Rename this replay:"],
      [replayNameLabelAttr(), "Replay name"],
      [
        replayStorageFullText(),
        "Storage is nearly full: the oldest replay was removed to make room.",
      ],
      [replayProblemHtml("exportFailed"), "Could not export the replay."],
      [
        replayProblemHtml("noDecompress"),
        "This replay is compressed and this browser can't open it.",
      ],
      [replayProblemHtml("invalidFile"), "Invalid replay file."],
      [replayProblemHtml("parseFailed"), "Failed to parse replay file."],
    ] as const)
      expect(label, english).not.toBe(english);
    useMessagesForTest(null);
    expect(replayPlayHtml()).toBe("PLAY");
  });

  it("have a key for each text and none of them is empty", () => {
    for (const [key, text] of Object.entries(messages)) {
      if (key.startsWith("replay.") || key === "over.replaySaved")
        expect(text.length, key).toBeGreaterThan(0);
    }
  });
});

describe("the replay code", () => {
  it("holds none of the old English any more", () => {
    const files: Record<string, string[]> = {
      "replay/replay.ts": [
        '"SAVE REPLAY"',
        '"ROUND ',
        '">ROUND ',
        '"MULTIPLAYER',
        '"SINGLE',
        '" BOT"',
        '" ROUND"',
        "Saving this one deletes",
        "The replay list is full",
        "Storage is nearly full",
        "No saved replays yet",
        ">PLAY<",
        "</svg>PLAY",
        'title="Rename"',
        'title="Download"',
        'title="Delete"',
        "Could not export",
        "this browser can't open",
        "Invalid replay file",
        "Failed to parse",
        '"WATCH ONLY"',
      ],
      "ui/screens.ts": [
        '"SAVED ✓"',
        "REPLAY SAVED",
        "Delete this <b>replay</b>",
        "Rename this replay",
        'aria-label="Replay name"',
      ],
    };
    for (const [file, old] of Object.entries(files)) {
      const code = readFileSync(resolve(web, file), "utf8");
      for (const text of old) expect(code.includes(text), `${file}: ${text}`).toBe(false);
    }
  });

  it("keeps what a replay stores in English, whatever the language", () => {
    // the name stored with a replay and the name of an exported file do not depend on the language
    const code = readFileSync(resolve(web, "replay/replay.ts"), "utf8");
    expect(code).toContain('endless: "ENDLESS"');
    expect(code).toContain('wide: "4 WIDE"');
    expect(code).toContain('battle: "BATTLE"');
  });
});

describe("the numbers in a replay title follow the language's digits", () => {
  it("writes the player count in them, as it does the bot count", () => {
    useMessagesForTest(messages as never, { id: "en", numberingSystem: "arabext" });
    const meta = { multi: 1, submode: "battle", modeName: "BATTLE", players: 4, stations: bots(2) };
    const title = replayTitleText(meta);
    expect(title).toContain("۴P");
    expect(title).toContain("۲ BOTS");
    expect(title).not.toMatch(/[0-9]/);
  });
});
