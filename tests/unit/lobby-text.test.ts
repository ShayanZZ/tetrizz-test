import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { pseudoMessage } from "../../apps/web/src/core/i18n";
import { messages } from "../../apps/web/src/i18n/locales/en";
import { tPlain, useMessagesForTest } from "../../apps/web/src/i18n";
import {
  arenaHeadings,
  arenaNames,
  autoValueText,
  botRowLabels,
  deviceLabelText,
  deviceNoteHtml,
  hudLevelLabelText,
  hudLinesLabelText,
  hudScoreLabelText,
  slotNameText,
  slotTypeText,
  targetLabelText,
  touchSwitchText,
} from "../../apps/web/src/versus/lobby-labels";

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

/** Everything the module can say with no arguments, as the code wrote it before the string table. */
function allTexts(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const type of ["user", "bot", "off"] as const) out["type " + type] = slotTypeText(type);
  for (const type of ["user", "bot", "off"]) out["name " + type] = slotNameText(type);
  out.keyboard = deviceLabelText("key");
  out.mouse = deviceLabelText("mouse");
  out.touch = touchSwitchText("touch");
  out.swipe = touchSwitchText("swipe");
  for (const note of ["none", "noFree", "cpu"] as const) out["note " + note] = deviceNoteHtml(note);
  for (const target of ["random", "attacker", "least", "most", "lowest"])
    out["target " + target] = targetLabelText(target);
  const bot = botRowLabels(1);
  out["bot title"] = bot.title;
  out["bot level"] = bot.level;
  out["bot auto pps"] = bot.autoPps;
  out["bot pps"] = bot.botPps;
  out["bot reset"] = bot.reset;
  out.auto = autoValueText();
  const names = arenaNames(2);
  out["arena region"] = names.region;
  out["arena hold and score"] = names.holdAndScore;
  out["arena hold"] = names.holdPiece;
  out["arena field"] = names.playfield;
  out["arena next pieces"] = names.nextPieces;
  out["arena next piece"] = names.nextPiece(0);
  for (const [k, v] of Object.entries(arenaHeadings())) out["heading " + k] = v;
  out["hud score"] = hudScoreLabelText(false);
  out["hud attack"] = hudScoreLabelText(true);
  out["hud level"] = hudLevelLabelText(false);
  out["hud apm"] = hudLevelLabelText(true);
  out["hud lines"] = hudLinesLabelText();
  return out;
}

describe("the versus setup screen's words", () => {
  it("read in English as the code wrote them before the string table", () => {
    expect(slotTypeText("user")).toBe("USER");
    expect(slotTypeText("bot")).toBe("BOT");
    expect(slotTypeText("off")).toBe("OFF");
    expect(slotNameText("user")).toBe("HUMAN");
    expect(slotNameText("bot")).toBe("CPU");
    expect(slotNameText("off")).toBe("EMPTY");
    expect(deviceLabelText("key")).toBe("KEYBOARD");
    expect(deviceLabelText("mouse")).toBe("MOUSE");
    expect(touchSwitchText("touch")).toBe("TOUCH");
    expect(touchSwitchText("swipe")).toBe("SWIPE");
    expect(deviceNoteHtml("none")).toBe("NO CONTROLLER AVAILABLE");
    expect(deviceNoteHtml("noFree")).toBe("NO FREE CONTROLLER<br>REASSIGN ONE FIRST");
    expect(deviceNoteHtml("cpu")).toBe("CPU CONTROLLED");
    expect(targetLabelText("random")).toBe("RANDOM");
    expect(targetLabelText("attacker")).toBe("LAST ATTACKER");
    expect(targetLabelText("least")).toBe("LEAST GARBAGE");
    expect(targetLabelText("most")).toBe("MOST GARBAGE");
    expect(targetLabelText("lowest")).toBe("LOWEST STACK");
    expect(autoValueText()).toBe("AUTO");
  });

  it("reads a target the page does not know, or one named like an object method, as RANDOM", () => {
    expect(targetLabelText("nonsense")).toBe("RANDOM");
    expect(targetLabelText("")).toBe("RANDOM");
    expect(targetLabelText("constructor")).toBe("RANDOM");
    expect(targetLabelText("toString")).toBe("RANDOM");
  });

  it("names a bot's rows and the extra arenas as the code wrote them", () => {
    expect(botRowLabels(0)).toEqual({
      title: "CPU 1",
      level: "LEVEL",
      autoPps: "AUTO PPS",
      botPps: "BOT PPS",
      reset: "Reset",
    });
    expect(botRowLabels(3).title).toBe("CPU 4");
    const names = arenaNames(2);
    expect(names.region).toBe("Player 3");
    expect(names.holdAndScore).toBe("Player 3 hold and score");
    expect(names.holdPiece).toBe("Player 3 hold piece");
    expect(names.playfield).toBe("Player 3 playfield");
    expect(names.nextPieces).toBe("Player 3 next pieces");
    expect(names.nextPiece(0)).toBe("Player 3 next piece 1");
    expect(names.nextPiece(4)).toBe("Player 3 next piece 5");
    expect(arenaHeadings()).toEqual({
      hold: "Hold",
      score: "Score",
      next: "Next",
      ping: "PING",
      cpuLevel: "CPU LEVEL",
      b2b: "B2B",
      level: "LEVEL",
      lines: "LINES",
      time: "TIME",
      pieces: "PIECES",
      pps: "PPS",
    });
  });

  it("writes the HUD labels of a station: SCORE or ATTACK, LEVEL or APM, LINES", () => {
    expect(hudScoreLabelText(false)).toBe("SCORE");
    expect(hudScoreLabelText(true)).toBe("ATTACK");
    expect(hudLevelLabelText(false)).toBe("LEVEL");
    expect(hudLevelLabelText(true)).toBe("APM");
    expect(hudLinesLabelText()).toBe("LINES");
  });

  it("escapes what goes into HTML or an attribute", () => {
    useMessagesForTest({
      ...messages,
      "vsLobby.botLevel": "A\"'&",
      "vsLobby.cpuTitle": "<i>{n}</i>",
      "a11y.playerHoldPiece": 'P{n} "hold"',
      "hud.hold": "5 < 6",
    });
    expect(botRowLabels(0).level).toBe("A&quot;&#39;&amp;");
    expect(botRowLabels(0).title).not.toContain("<");
    expect(arenaNames(0).holdPiece).toBe("P1 &quot;hold&quot;");
    expect(arenaHeadings().hold).toBe("5 &lt; 6");
  });

  it("changes every text in the pseudo language and comes back in English", () => {
    const english = allTexts();
    useMessagesForTest(pseudoTable());
    const pseudo = allTexts();
    for (const [name, text] of Object.entries(english)) {
      expect(pseudo[name], name).not.toBe(text);
    }
    expect(pseudo["note noFree"]).toContain("<br>");
    expect(pseudo["arena region"]).toContain("3");
    useMessagesForTest(null);
    expect(allTexts()).toEqual(english);
  });

  it("writes the countdown's GO from the table and changes it in the pseudo language", () => {
    expect(tPlain("countdown.go")).toBe("GO");
    useMessagesForTest(pseudoTable());
    expect(tPlain("countdown.go")).not.toBe("GO");
    useMessagesForTest(null);
    expect(tPlain("countdown.go")).toBe("GO");
  });

  it("has a key for every target and device and none of the new keys is empty", () => {
    for (const id of ["random", "attacker", "least", "most", "lowest"]) {
      expect(Object.hasOwn(messages, "target." + id), id).toBe(true);
    }
    for (const [key, text] of Object.entries(messages)) {
      if (key.startsWith("vsLobby.") || key.startsWith("target.")) {
        expect(text.length, key).toBeGreaterThan(0);
      }
    }
  });
});

/** The file's code with comments left out: a guard must not be fooled by a comment. */
function codeOf(path: string): string {
  return readFileSync(resolve(web, path), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}

describe("the old English is gone from the code", () => {
  it("is not written into versus/lobby.ts any more", () => {
    const code = codeOf("versus/lobby.ts");
    const old = [
      '"RANDOM"',
      "LAST ATTACKER",
      "LEAST GARBAGE",
      "MOST GARBAGE",
      "LOWEST STACK",
      '"KEYBOARD"',
      '"MOUSE"',
      ">TOUCH<",
      ">SWIPE<",
      "NO CONTROLLER AVAILABLE",
      "NO FREE CONTROLLER",
      "REASSIGN ONE FIRST",
      "CPU CONTROLLED",
      '"HUMAN"',
      '"EMPTY"',
      '"CPU"',
      '" HUMAN"',
      ">LEVEL<",
      ">AUTO PPS<",
      ">BOT PPS<",
      'title="Reset"',
      '"AUTO"',
      '"ON"',
      '"OFF"',
      ">Hold<",
      ">Score<",
      ">Next<",
      ">PING<",
      ">CPU LEVEL<",
      ">B2B<",
      ">TIME<",
      ">PIECES<",
      ">PPS<",
      ">LINES<",
      "Player ${k + 1}",
      "toUpperCase()",
    ];
    for (const text of old) expect(code.includes(text), text).toBe(false);
  });

  it("is not written into the countdown of game/game.ts, and the unreachable summary is gone", () => {
    const game = codeOf("game/game.ts");
    expect(game.includes('mpBannerAll("GO"')).toBe(false);
    expect(game.includes('bannerBoth("GO"')).toBe(false);
    for (const file of ["versus/lobby.ts", "ui/settings.ts"]) {
      expect(codeOf(file).includes("mpLobbySummary"), file).toBe(false);
    }
  });

  it("is not written into ui/menus.ts any more", () => {
    const code = codeOf("ui/menus.ts");
    for (const text of ['"ATTACK"', '"SCORE"', '"APM"', '"LEVEL"', '"LINES"']) {
      expect(code.includes(text), text).toBe(false);
    }
  });
});
