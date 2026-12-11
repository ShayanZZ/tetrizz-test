import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { pseudoMessage } from "../../apps/web/src/core/i18n";
import { messages } from "../../apps/web/src/i18n/locales/en";
import { useMessagesForTest } from "../../apps/web/src/i18n";
import * as text from "../../apps/web/src/ui/screen-text";
import { modeLabel } from "../../apps/web/src/net/public-rooms";
import { replayModeName } from "../../apps/web/src/replay/replay-labels";

beforeAll(() => {
  vi.stubGlobal("document", { documentElement: {}, querySelectorAll: () => [] });
});
afterAll(() => {
  vi.unstubAllGlobals();
});
afterEach(() => useMessagesForTest(null));

// The texts as `ui/screens.ts` wrote them before they moved into the string table (copied, not imported).
const OLD: Record<string, string> = {
  settingsSavedNote: "Settings saved ✓",
  keepOneInputNote: "Keep at least one input method enabled",
  keepTouchOrSwipeNote: "At least one of TOUCH / SWIPE must stay on",
  clearScoresQuestion: "Delete <b>all scoreboard records</b>?<br>This cannot be undone.",
  practiceResetQuestion:
    "Reset <b>Practice settings</b> to defaults?<br>Your saved boards are kept.",
  versusResetQuestion: "Reset <b>Versus settings</b> to defaults?",
  touchResetQuestion: "Reset <b>touch layout</b> and <b>gestures</b> to defaults?",
  leaveToMenuQuestion: "Leave the room and return to <b>MAIN MENU</b>?",
  quitToMenuQuestion: "Quit to <b>MAIN MENU</b>?<br>Your current game will be lost.",
  restartGameQuestion: "Restart this game?<br>Your current progress will be lost.",
  confirmResetLabel: "RESET",
  confirmDeleteAllLabel: "DELETE ALL",
  confirmLeaveLabel: "LEAVE",
  confirmQuitLabel: "QUIT",
  confirmRestartLabel: "RESTART",
  confirmDeleteLabel: "DELETE",
};

type Plain = () => string;
const plain = (name: string): Plain => (text as unknown as Record<string, Plain>)[name] as Plain;

describe("the words of the dialogs and notes of the menu screens", () => {
  it("read as they did before they moved into the table", () => {
    for (const [name, expected] of Object.entries(OLD)) expect(plain(name)(), name).toBe(expected);
    expect(text.touchPresetDeleteQuestion("MY SET")).toBe(
      "Delete preset <b>MY SET</b>?<br>This cannot be undone.",
    );
  });

  it("name a device with the word the Controls screen uses for it", () => {
    for (const [dev, word] of [
      ["key", "keyboard"],
      ["mouse", "mouse"],
      ["pad", "gamepad"],
    ] as const)
      expect(text.bindingsResetQuestion(dev), dev).toBe(
        `Reset <b>${word}</b> bindings to defaults?`,
      );
    expect(messages["controls.deviceKey"]).toBe(messages["controls.keyboard"].toLowerCase());
    expect(messages["controls.devicePad"]).toBe(messages["controls.gamepad"].toLowerCase());
  });

  it("escape what the player typed or the page stored", () => {
    expect(text.touchPresetDeleteQuestion('<img src=x onerror="1">')).toBe(
      "Delete preset <b>&lt;img src=x onerror=&quot;1&quot;&gt;</b>?<br>This cannot be undone.",
    );
    expect(text.bindingsResetQuestion("<i>")).toBe("Reset <b>&lt;i&gt;</b> bindings to defaults?");
    expect(text.bindingsResetQuestion("constructor")).toBe(
      "Reset <b>constructor</b> bindings to defaults?",
    );
  });

  it("change in another language, and what was typed stays", () => {
    const pseudo: Record<string, string> = {};
    for (const [key, value] of Object.entries(messages)) pseudo[key] = pseudoMessage(value);
    useMessagesForTest(pseudo);
    for (const [name, expected] of Object.entries(OLD))
      expect(plain(name)(), name).not.toBe(expected);
    const question = text.touchPresetDeleteQuestion("MY SET");
    expect(question).toContain("MY SET");
    expect(question).not.toBe("Delete preset <b>MY SET</b>?<br>This cannot be undone.");
    expect(text.bindingsResetQuestion("pad")).not.toBe(
      "Reset <b>gamepad</b> bindings to defaults?",
    );
  });
});

describe("the mode of a public room", () => {
  it("is named in the language for a mode the page knows and read as a label for any other", () => {
    for (const [id, word] of [
      ["battle", "BATTLE"],
      ["wide", "4 WIDE"],
      ["endless", "ENDLESS"],
      ["ultra", "ULTRA"],
      ["sprint", "SPRINT"],
    ] as const)
      expect(modeLabel(id), id).toBe(word);
    expect(modeLabel("wide-4")).toBe("WIDE 4");
    expect(modeLabel("constructor")).toBe("CONSTRUCTOR");
    expect(modeLabel("__proto__")).toBe("PROTO");
    expect(modeLabel("")).toBe("");
    const pseudo: Record<string, string> = {};
    for (const [key, value] of Object.entries(messages)) pseudo[key] = pseudoMessage(value);
    useMessagesForTest(pseudo);
    expect(modeLabel("battle")).not.toBe("BATTLE");
    expect(modeLabel("wide-4")).toBe("WIDE 4");
  });

  it("is named as the title of a saved replay names the same mode", () => {
    for (const id of ["battle", "wide", "endless", "ultra", "sprint"])
      expect(modeLabel(id), id).toBe(replayModeName({ multi: 1, submode: id }, true));
  });
});
