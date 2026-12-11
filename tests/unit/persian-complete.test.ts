import { describe, expect, it } from "vitest";
import { messages as english } from "../../apps/web/src/i18n/locales/en";
import { messages as persian } from "../../apps/web/src/i18n/locales/fa";

/**
 * Keys whose text is the same in every language (an acronym, a unit, a key label printed on a
 * keycap). They are left out of `fa.ts` on purpose and show the English text. A key that is not
 * on this list needs a Persian text: add the text, or add the key here with a reason.
 */
const SAME_IN_EVERY_LANGUAGE = [
  "hud.b2b",
  "library.fumenPlaceholder",
  "stat.pps",
  "options.das",
  "options.ms",
  "options.arr",
  "options.sdf",
  "colorTheme.lcd",
  "handling.presetTip",
  "snapshot.titleFor",
  "boardPreset.tsdA",
  "boardPreset.tsdB",
  "boardPreset.tsdC",
  "boardPreset.tsdD",
  "boardPreset.tstA",
  "boardPreset.tstB",
  "boardPreset.tstC",
  "clear.spinLines",
  "chip.b2b",
  "stat.apm",
  "vsLobby.nameCpu",
  "vsLobby.cpuTitle",
  "ping.ms",
  "keyName.escape",
  "keyName.numpad",
  "mouseName.numbered",
];

describe("the Persian table is complete (Phase 10e-4f)", () => {
  const englishKeys = Object.keys(english);
  const persianKeys = new Set(Object.keys(persian));

  it("has a text for every English key except the ones that read the same in every language", () => {
    const missing = englishKeys.filter(
      (k) => !persianKeys.has(k) && !SAME_IN_EVERY_LANGUAGE.includes(k),
    );
    expect(missing).toEqual([]);
  });

  it("does not list a key as the same in every language when it has a Persian text", () => {
    expect(SAME_IN_EVERY_LANGUAGE.filter((k) => persianKeys.has(k))).toEqual([]);
  });

  it("only lists keys that exist in English", () => {
    expect(SAME_IN_EVERY_LANGUAGE.filter((k) => !(k in english))).toEqual([]);
  });

  it("keeps the words that name a button the same as the button", () => {
    // Texts that quote another text must match it (see docs/TRANSLATING.md).
    expect(persian["online.visPublicNote"]).toContain(persian["online.publicRooms"]);
    expect(persian["publicRooms.empty"]).toContain(persian["online.visPublic"]);
    expect(persian["online.rcClosedNote"]).toContain(persian["multiplayer.online"]);
    expect(persian["online.rcClosedNote"]).toContain(persian["multiplayer.title"]);
    expect(persian["online.save"]).toBe(persian["options.save"]);
    expect(persian["online.leave"]).toBe(persian["confirm.leave"]);
    expect(persian["confirm.reset"]).toBe(persian["common.resetTip"]);
    expect(persian["confirm.deleteAll"]).toBe(persian["library.deleteAll"]);
    expect(persian["controls.deviceKey"]).toBe(persian["controls.keyboard"]);
    expect(persian["controls.deviceMouse"]).toBe(persian["controls.mouse"]);
    expect(persian["controls.devicePad"]).toBe(persian["controls.gamepad"]);
    expect(persian["publicRooms.modeWide"]).toBe(persian["common.fourWide"]);
    expect(persian["publicRooms.modeEndless"]).toBe(persian["common.endless"]);
    expect(persian["publicRooms.modeUltra"]).toBe(persian["common.ultra"]);
    expect(persian["publicRooms.modeSprint"]).toBe(persian["common.sprint"]);
    expect(persian["publicRooms.modeBattle"]).toBe(persian["replay.modeBattle"]);
    expect(persian["versus.keepTouchOrSwipe"]).toContain(persian["vsLobby.touch"]);
    expect(persian["versus.keepTouchOrSwipe"]).toContain(persian["vsLobby.swipe"]);
  });
});
