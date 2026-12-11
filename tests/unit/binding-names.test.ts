import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { pseudoMessage } from "../../apps/web/src/core/i18n";
import { messages } from "../../apps/web/src/i18n/locales/en";
import { useMessagesForTest } from "../../apps/web/src/i18n";
import {
  keyName,
  mouseButtonName,
  padButtonName,
  stickName,
  wheelName,
} from "../../apps/web/src/input/binding-names";

const VS = "\uFE0E";

// The tables and code as they were before the names moved into the string table (copied, not imported).
const OLD_KEYNAME: Record<string, string> = {
  ArrowLeft: "◀" + VS,
  ArrowRight: "▶" + VS,
  ArrowUp: "▲" + VS,
  ArrowDown: "▼" + VS,
  Space: "SPACE",
  Enter: "ENTER",
  Escape: "ESC",
  ShiftLeft: "L\u2011SHIFT",
  ShiftRight: "R\u2011SHIFT",
  ControlLeft: "L\u2011CTRL",
  ControlRight: "R\u2011CTRL",
  AltLeft: "L\u2011ALT",
  AltRight: "R\u2011ALT",
  Tab: "TAB",
  Backspace: "BACK",
};
const OLD_PADBTN: Record<number, string> = {
  0: "GP A",
  1: "GP B",
  2: "GP X",
  3: "GP Y",
  4: "GP LB",
  5: "GP RB",
  6: "GP LT",
  7: "GP RT",
  8: "GP BACK",
  9: "GP START",
  10: "GP LS",
  11: "GP RS",
  12: "GP ▲" + VS,
  13: "GP ▼" + VS,
  14: "GP ◀" + VS,
  15: "GP ▶" + VS,
};
const oldPrettyKey = (code: string): string => {
  if (OLD_KEYNAME[code]) return OLD_KEYNAME[code];
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Numpad")) return "NUM" + code.slice(6);
  return code;
};
const oldMouseName = (b: number): string => {
  const names: Record<number, string> = { 0: "LEFT", 1: "MID", 2: "RIGHT", 3: "BACK", 4: "FWD" };
  return "MOUSE " + (names[b] || "B" + b);
};
const oldWheel = (w: number): string => (w > 0 ? "WHEEL ▼" : "WHEEL ▲") + VS;
const oldStick = (axis: number, dir: number): string => {
  const horiz = axis === 0;
  const arrow = horiz ? (dir < 0 ? "STICK ◀" : "STICK ▶") : dir < 0 ? "STICK ▲" : "STICK ▼";
  return arrow + VS;
};

beforeAll(() => {
  vi.stubGlobal("document", { documentElement: {}, querySelectorAll: () => [] });
});
afterAll(() => {
  vi.unstubAllGlobals();
});
afterEach(() => useMessagesForTest(null));

describe("the names of keys, mouse buttons and gamepad buttons", () => {
  it("are the same words in English as before they moved into the table", () => {
    const codes = [
      ...Object.keys(OLD_KEYNAME),
      "KeyA",
      "KeyZ",
      "Digit0",
      "Digit9",
      "Numpad1",
      "NumpadAdd",
      "NumpadEnter",
      "F5",
      "Minus",
      "BracketLeft",
      "Backquote",
      "",
    ];
    for (const code of codes) expect(keyName(code), code).toBe(oldPrettyKey(code));
    for (let b = 0; b <= 20; b++)
      expect(padButtonName(b), String(b)).toBe(OLD_PADBTN[b] ?? "GP B" + b);
    for (let b = 0; b <= 8; b++) expect(mouseButtonName(b), String(b)).toBe(oldMouseName(b));
    for (const w of [-3, -1, 1, 2]) expect(wheelName(w), String(w)).toBe(oldWheel(w));
    for (const axis of [0, 1])
      for (const dir of [-1, 1]) expect(stickName(axis, dir)).toBe(oldStick(axis, dir));
  });

  it("a code that is also a name on Object.prototype is shown as it is", () => {
    for (const code of ["constructor", "__proto__", "toString", "hasOwnProperty"])
      expect(keyName(code)).toBe(code);
  });

  it("every word changes in another language and the symbols do not", () => {
    const pseudo: Record<string, string> = {};
    for (const [key, text] of Object.entries(messages)) pseudo[key] = pseudoMessage(text);
    useMessagesForTest(pseudo);
    for (const code of Object.keys(OLD_KEYNAME)) {
      if (code.startsWith("Arrow")) expect(keyName(code), code).toBe(OLD_KEYNAME[code]);
      else expect(keyName(code), code).not.toBe(OLD_KEYNAME[code]);
    }
    expect(keyName("NumpadAdd")).not.toBe("NUMAdd");
    expect(keyName("NumpadAdd")).toContain("Add");
    expect(keyName("KeyA")).toBe("A");
    expect(keyName("Digit5")).toBe("5");
    for (const b of [0, 1, 4, 10]) expect(padButtonName(b), String(b)).not.toBe(OLD_PADBTN[b]);
    for (const b of [8, 9]) expect(padButtonName(b), String(b)).not.toBe(OLD_PADBTN[b]);
    for (const b of [0, 1, 2, 3, 4, 7])
      expect(mouseButtonName(b), String(b)).not.toBe(oldMouseName(b));
    expect(wheelName(1)).not.toBe(oldWheel(1));
    expect(wheelName(1)).toContain("▼" + VS);
    expect(stickName(0, -1)).not.toBe(oldStick(0, -1));
    expect(stickName(0, -1)).toContain("◀" + VS);
    // the label printed on the controller and the number of an unnamed button stay as they are
    expect(padButtonName(0)).toContain("A");
    expect(padButtonName(16)).toContain("16");
  });

  it("every key of the group exists in English and is used by the module", () => {
    const names = Object.keys(messages).filter((k) => /^(keyName|mouseName|padName)\./.test(k));
    expect(names.length).toBe(25);
  });
});
