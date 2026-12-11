import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { pseudoMessage } from "../../apps/web/src/core/i18n";
import { messages } from "../../apps/web/src/i18n/locales/en";
import { tPlain, useMessagesForTest } from "../../apps/web/src/i18n";
import {
  matchResultText,
  playerRowNameHtml,
  playerRowTip,
  roundLabelText,
  roundResultText,
  vsStatLabel,
  winnerTitleText,
  type VsStatId,
} from "../../apps/web/src/versus/round-labels";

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

/** Every stat box of the versus screens, with the English the code wrote before the string table. */
const STAT_ENGLISH: Record<VsStatId, string> = {
  wins: "WINS",
  level: "LEVEL",
  lines: "LINES",
  maxCombo: "MAX COMBO",
  pieces: "PIECES",
  pps: "PPS",
  time: "TIME",
  score: "SCORE",
  atkSent: "ATK SENT",
  atkRecv: "ATK RECV",
  attackSent: "ATTACK SENT",
  attackReceived: "ATTACK RECEIVED",
  apm: "APM",
  totalAttackSent: "TOTAL ATTACK SENT",
  clearTime: "CLEAR TIME",
  finalScore: "FINAL SCORE",
  survivalTime: "SURVIVAL TIME",
};

describe("the round banners and the end of a match", () => {
  it("read in English as the code wrote them before the string table", () => {
    expect(roundLabelText(1)).toBe("ROUND 1");
    expect(roundLabelText(12)).toBe("ROUND 12");
    expect(roundResultText(true)).toBe("ROUND WON");
    expect(roundResultText(false)).toBe("ROUND LOST");
    expect(matchResultText(true)).toBe("VICTORY");
    expect(matchResultText(false)).toBe("DEFEAT");
    expect(winnerTitleText("P1")).toBe("P1 WINS");
    expect(winnerTitleText("B3")).toBe("B3 WINS");
  });

  it("names a row of the result screen as before, and escapes the name", () => {
    expect(playerRowNameHtml("P1", "plain")).toBe("P1");
    expect(playerRowNameHtml("P1", "you")).toBe("P1 · YOU");
    expect(playerRowNameHtml("P2", "human")).toBe("P2 · HUMAN");
    expect(playerRowNameHtml("B2", "bot", 7)).toBe("B2 (LV 7)");
    expect(playerRowNameHtml("<i>x</i>", "plain")).toBe("&lt;i&gt;x&lt;/i&gt;");
    expect(playerRowNameHtml("<i>x</i>", "you")).toBe("&lt;i&gt;x&lt;/i&gt; · YOU");
    expect(playerRowNameHtml('a"b', "bot", 3)).toBe("a&quot;b (LV 3)");
  });

  it("has the row tooltip as before and escapes it for a quoted attribute", () => {
    expect(playerRowTip()).toBe("Tap to see this player&#39;s details");
    useMessagesForTest({ ...messages, "match.rowTip": 'say "hi" & more' });
    expect(playerRowTip()).toBe("say &quot;hi&quot; &amp; more");
  });

  it("labels every stat box as the code wrote it before the string table", () => {
    for (const [id, english] of Object.entries(STAT_ENGLISH)) {
      expect(vsStatLabel(id as VsStatId), id).toBe(english);
    }
  });

  it("changes every one of these texts in the test language, and English comes back", () => {
    useMessagesForTest(pseudoTable());
    expect(roundLabelText(3)).not.toBe("ROUND 3");
    expect(roundLabelText(3)).toContain("3");
    expect(roundResultText(true)).not.toBe("ROUND WON");
    expect(roundResultText(false)).not.toBe("ROUND LOST");
    expect(matchResultText(true)).not.toBe("VICTORY");
    expect(matchResultText(false)).not.toBe("DEFEAT");
    const title = winnerTitleText("P1");
    expect(title).not.toBe("P1 WINS");
    // a player's name is a name and survives
    expect(title).toContain("P1");
    expect(playerRowNameHtml("P1", "you")).not.toBe("P1 · YOU");
    expect(playerRowNameHtml("P1", "human")).not.toBe("P1 · HUMAN");
    const bot = playerRowNameHtml("B2", "bot", 7);
    expect(bot).not.toBe("B2 (LV 7)");
    expect(bot).toContain("B2");
    expect(bot).toContain("7");
    expect(playerRowTip()).not.toBe("Tap to see this player&#39;s details");
    for (const [id, english] of Object.entries(STAT_ENGLISH)) {
      expect(vsStatLabel(id as VsStatId), id).not.toBe(english);
    }
    useMessagesForTest(null);
    expect(winnerTitleText("P1")).toBe("P1 WINS");
    expect(vsStatLabel("survivalTime")).toBe("SURVIVAL TIME");
  });

  it("has a key for every stat id and no key of the new group is empty", () => {
    for (const id of Object.keys(STAT_ENGLISH)) {
      expect(tPlain(("stat." + id) as never).length, id).toBeGreaterThan(0);
    }
    for (const [key, text] of Object.entries(messages)) {
      if (key.startsWith("round.") || key.startsWith("match."))
        expect(text.length, key).toBeGreaterThan(0);
    }
  });

  it("is not written into rounds.ts, the HUD markup or the label module's callers any more", () => {
    const code = readFileSync(resolve(web, "versus/rounds.ts"), "utf8");
    const old = [
      '"ROUND ',
      "ROUND WON",
      "ROUND LOST",
      '"VICTORY"',
      '"DEFEAT"',
      '" WINS"',
      "· YOU",
      "· HUMAN",
      '" (LV ',
      "Tap to see this player",
      '"WINS"',
      '"ATK SENT"',
      '"ATK RECV"',
      '"SURVIVAL TIME"',
      '"FINAL SCORE"',
      '"CLEAR TIME"',
      '"TOTAL ATTACK SENT"',
      '"ATTACK RECEIVED"',
      '"MAX COMBO"',
      '"APM"',
      '"PIECES"',
      '"LEVEL"',
    ];
    for (const text of old) expect(code.includes(text), text).toBe(false);
    // the numbers go through the language too (see number-text.test.ts)
    expect(code.includes("toLocaleString")).toBe(false);
    const html = readFileSync(resolve(web, "../index.html"), "utf8");
    expect(html.includes(">ROUND 1<")).toBe(false);
  });
});
