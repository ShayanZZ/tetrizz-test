import { VS } from "../core/glyphs";
import { tPlain, type MessageKey } from "../i18n";

/**
 * The names the binding lists show for a key, a mouse button, the wheel, a stick and a gamepad
 * button. A name that is a word (SPACE, ENTER, BACK, START) is a message of the string table; a
 * name that is only a symbol (an arrow, the letters on a keycap, the labels printed on a
 * controller: A, B, X, Y, LB, RB, LT, RT, LS, RS) is the same in every language and stays here.
 * What a binding stores (`{ t: "key", code: "Space" }`) never depends on the language, so a
 * saved binding changes language with the page. The text is plain text; a caller that writes it
 * into markup escapes it.
 */

/** An arrow with the text-presentation mark, so a phone does not draw it as a coloured emoji. */
const arrow = (symbol: string): string => symbol + VS;

/** Keys that are drawn as an arrow, whatever the language. */
const ARROW_KEYS: Readonly<Record<string, string>> = {
  ArrowLeft: arrow("◀"),
  ArrowRight: arrow("▶"),
  ArrowUp: arrow("▲"),
  ArrowDown: arrow("▼"),
};

/** Keys that are named by a word. */
const WORD_KEYS: Readonly<Record<string, MessageKey>> = {
  Space: "keyName.space",
  Enter: "keyName.enter",
  Escape: "keyName.escape",
  ShiftLeft: "keyName.shiftLeft",
  ShiftRight: "keyName.shiftRight",
  ControlLeft: "keyName.ctrlLeft",
  ControlRight: "keyName.ctrlRight",
  AltLeft: "keyName.altLeft",
  AltRight: "keyName.altRight",
  Tab: "keyName.tab",
  Backspace: "keyName.backspace",
};

const has = (map: object, key: string | number): boolean => Object.hasOwn(map, key);

/** The name of the key with this `KeyboardEvent.code`. A code the page has no name for is shown as it is. */
export function keyName(code: string): string {
  if (has(ARROW_KEYS, code)) return ARROW_KEYS[code] as string;
  if (has(WORD_KEYS, code)) return tPlain(WORD_KEYS[code] as MessageKey);
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Numpad")) return tPlain("keyName.numpad", { key: code.slice(6) });
  return code;
}

const MOUSE_BUTTON_KEYS: Readonly<Record<number, MessageKey>> = {
  0: "mouseName.left",
  1: "mouseName.middle",
  2: "mouseName.right",
  3: "mouseName.back",
  4: "mouseName.forward",
};

/** The name of a mouse button (`MOUSE LEFT`; a button the page has no word for is `MOUSE B7`). */
export function mouseButtonName(button: number): string {
  const key = has(MOUSE_BUTTON_KEYS, button) ? MOUSE_BUTTON_KEYS[button] : undefined;
  const name = key ? tPlain(key) : tPlain("mouseName.numbered", { n: String(button) });
  return tPlain("mouseName.button", { name });
}

/** The name of a wheel direction: a positive step is down. */
export function wheelName(direction: number): string {
  return tPlain("mouseName.wheel", { arrow: arrow(direction > 0 ? "▼" : "▲") });
}

/** The name of a stick direction: axis 0 is left and right, axis 1 is up and down; a negative direction is left or up. */
export function stickName(axis: number, direction: number): string {
  const symbol = axis === 0 ? (direction < 0 ? "◀" : "▶") : direction < 0 ? "▲" : "▼";
  return tPlain("padName.stick", { arrow: arrow(symbol) });
}

/** The labels printed on a standard gamepad and its four arrow buttons; the same in every language. */
const PAD_SYMBOLS: Readonly<Record<number, string>> = {
  0: "A",
  1: "B",
  2: "X",
  3: "Y",
  4: "LB",
  5: "RB",
  6: "LT",
  7: "RT",
  10: "LS",
  11: "RS",
  12: arrow("▲"),
  13: arrow("▼"),
  14: arrow("◀"),
  15: arrow("▶"),
};

/** The name of a gamepad button (`GP A`; a button the page has no name for is `GP B16`). */
export function padButtonName(button: number): string {
  if (button === 8) return tPlain("padName.button", { button: tPlain("padName.back") });
  if (button === 9) return tPlain("padName.button", { button: tPlain("padName.start") });
  if (has(PAD_SYMBOLS, button))
    return tPlain("padName.button", { button: PAD_SYMBOLS[button] as string });
  return tPlain("padName.numbered", { n: String(button) });
}
