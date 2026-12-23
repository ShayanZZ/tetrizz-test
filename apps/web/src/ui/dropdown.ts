/**
 * The page's drop-down menu: one list of choices that opens under (or over) the button that was
 * pressed, with rounded corners and a short fade-and-slide in and out. It is used wherever a
 * setting has three or more choices (block shape, block style, colour theme, ghost piece, motion,
 * online backend, the touch gestures, the versus target and the language), instead of a button
 * that steps through the choices one press at a time or a native `<select>`, whose list the
 * browser draws with square corners and cannot animate.
 *
 * The list is a `position: fixed` element on `<body>`, so no scrolling screen can clip it, and it
 * follows its button while it is open (a frame loop re-places it and closes it when the button
 * goes away). The mouse, touch, keyboard and gamepad all work on it:
 *
 * - pointer: a press outside closes it, a press on the button toggles it;
 * - keyboard: Up/Down (and Left/Right), Home, End move, Enter and Space choose, Escape closes it
 *   and gives the focus back to the button, Tab closes it and moves on;
 * - gamepad: `input/gamepad.ts` calls {@link dropdownMove}, {@link dropdownConfirm} and
 *   {@link closeDropdown} while a list is open.
 *
 * The component knows nothing about settings: a button is given a {@link DropdownSpec} that says
 * what the choices are, which one is set and what to do when another is picked.
 */
import { isReducedMotion } from "../core/config";
import { gameState, setKbFocus } from "../game/game";

/** One choice in a drop-down list. */
export interface DropdownChoice {
  readonly id: string;
  readonly label: string;
  /** A choice that is shown but cannot be picked now (its reason goes in `title`). */
  readonly disabled?: boolean;
  readonly title?: string;
  /** Language and direction of the label, for a list that shows every language in its own. */
  readonly lang?: string;
  readonly dir?: "ltr" | "rtl";
}

/** What a drop-down needs to know about the setting it shows. */
export interface DropdownSpec {
  /** The choices, asked for each time the list opens (labels follow the language). */
  readonly choices: () => readonly DropdownChoice[];
  /** The id of the choice that is set now. */
  readonly value: () => string;
  /** Called with the id of a choice the player picks; never the one set now, never a disabled one. */
  readonly pick: (id: string) => void;
  /** The list's accessible name (the name of the setting). */
  readonly name?: () => string;
}

interface OpenList {
  readonly trigger: HTMLElement;
  readonly spec: DropdownSpec;
  readonly menu: HTMLElement;
  readonly options: HTMLButtonElement[];
  readonly choices: readonly DropdownChoice[];
  active: number;
  frame: number;
  placedKey: string;
}

/** How long the list takes to fade out; it is removed a little after. */
const CLOSE_MS = 150;
/** Space kept between the list and the edge of the window, and between the list and its button. */
const EDGE = 8;
const GAP = 4;

const specs = new WeakMap<HTMLElement, DropdownSpec>();
let open: OpenList | null = null;

/** Gives a button its list, for a button that is not one of the settings in `ui/choice-menus.ts`. */
export function setDropdownSpec(trigger: HTMLElement, spec: DropdownSpec): void {
  specs.set(trigger, spec);
}

/** The spec given with {@link setDropdownSpec}, or undefined. */
export function dropdownSpecOf(trigger: HTMLElement): DropdownSpec | undefined {
  return specs.get(trigger);
}

/** True while a list is showing (or fading in). */
export function isDropdownOpen(): boolean {
  return open !== null;
}

/**
 * Opens the list of `trigger`, or closes it when it is the one that is open. `byKeyboard` says the
 * press came from a key or a gamepad button (a click without a pointer): the focus then goes into
 * the list, and back to the button when it closes.
 */
export function toggleDropdown(
  trigger: HTMLElement,
  spec: DropdownSpec,
  byKeyboard = usingKeyboard(),
): void {
  if (open && open.trigger === trigger) {
    closeDropdown({ focusTrigger: byKeyboard });
    return;
  }
  openDropdown(trigger, spec, byKeyboard);
}

function usingKeyboard(): boolean {
  return Boolean(gameState.kbNavActive) && !gameState._ptrInput;
}

function stop(e: Event): void {
  e.preventDefault();
  e.stopImmediatePropagation();
}

function openDropdown(trigger: HTMLElement, spec: DropdownSpec, byKeyboard: boolean): void {
  closeDropdown({ immediate: true });
  const choices = spec.choices();
  if (choices.length === 0) return;
  const value = spec.value();

  const menu = document.createElement("div");
  menu.className = "dd-menu";
  menu.setAttribute("role", "listbox");
  const name = spec.name?.() ?? "";
  if (name) menu.setAttribute("aria-label", name);

  const options = choices.map((choice) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "dd-opt";
    button.tabIndex = -1;
    button.dataset["id"] = choice.id;
    button.setAttribute("role", "option");
    button.setAttribute("aria-selected", String(choice.id === value));
    button.textContent = choice.label;
    if (choice.lang) button.lang = choice.lang;
    if (choice.dir) button.dir = choice.dir;
    if (choice.title) button.title = choice.title;
    if (choice.disabled) button.setAttribute("aria-disabled", "true");
    menu.appendChild(button);
    return button;
  });

  const at = Math.max(
    0,
    choices.findIndex((choice) => choice.id === value),
  );
  const list: OpenList = {
    trigger,
    spec,
    menu,
    options,
    choices,
    active: at,
    frame: 0,
    placedKey: "",
  };
  open = list;
  const instant = isReducedMotion();
  if (instant) menu.classList.add("instant");
  document.body.appendChild(menu);
  trigger.setAttribute("aria-haspopup", "listbox");
  trigger.setAttribute("aria-expanded", "true");
  setActive(list, at, false);
  place(list);
  // The list starts drawn in its closed state; the next frame adds the class that animates it in.
  void menu.offsetWidth;
  menu.classList.add("open");

  menu.addEventListener("click", onMenuClick);
  menu.addEventListener("pointerover", onMenuHover);
  document.addEventListener("pointerdown", onOutsidePress, true);
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("resize", onWindowChange);
  if (byKeyboard) options[at]?.focus({ preventScroll: true });
  list.frame = requestAnimationFrame(follow);
}

/**
 * Closes the list. It fades out (and is removed a moment later) unless `immediate` is set or the
 * page is in reduced motion. `focusTrigger` gives the focus mark back to the button, which is what
 * the keyboard and the gamepad want; a pointer press leaves the button unfocused like every other
 * button of the menus.
 */
export function closeDropdown(opts: { immediate?: boolean; focusTrigger?: boolean } = {}): void {
  const list = open;
  if (!list) return;
  open = null;
  cancelAnimationFrame(list.frame);
  document.removeEventListener("pointerdown", onOutsidePress, true);
  window.removeEventListener("keydown", onKey, true);
  window.removeEventListener("resize", onWindowChange);
  list.trigger.setAttribute("aria-expanded", "false");
  if (opts.focusTrigger && list.trigger.isConnected) {
    setKbFocus(list.trigger);
    if (document.activeElement !== list.trigger) list.trigger.focus({ preventScroll: true });
  } else if (list.menu.contains(document.activeElement)) list.trigger.blur();
  const { menu } = list;
  menu.classList.remove("open");
  if (opts.immediate || isReducedMotion()) {
    menu.remove();
    return;
  }
  menu.classList.add("closing");
  window.setTimeout(() => menu.remove(), CLOSE_MS);
}

/** Moves the highlight one choice with the d-pad or an arrow, skipping choices that cannot be picked. */
export function dropdownMove(dir: "up" | "down" | "left" | "right"): void {
  if (open) step(open, dir === "up" || dir === "left" ? -1 : 1);
}

/** Picks the highlighted choice (Enter, Space, the gamepad's A). */
export function dropdownConfirm(): void {
  if (open) choose(open, open.active, true);
}

function enabled(list: OpenList, i: number): boolean {
  return !list.choices[i]?.disabled;
}

function step(list: OpenList, delta: number): void {
  const n = list.options.length;
  let i = list.active;
  for (let tries = 0; tries < n; tries++) {
    i = (i + delta + n) % n;
    if (enabled(list, i)) {
      setActive(list, i, true);
      return;
    }
  }
}

function setActive(list: OpenList, i: number, focus: boolean): void {
  list.options.forEach((option, j) => option.classList.toggle("act", j === i));
  list.active = i;
  const option = list.options[i];
  if (!option) return;
  if (focus) option.focus({ preventScroll: true });
  option.scrollIntoView({ block: "nearest" });
}

function choose(list: OpenList, i: number, byKeyboard: boolean): void {
  const choice = list.choices[i];
  if (!choice || choice.disabled) return;
  const changed = choice.id !== list.spec.value();
  closeDropdown({ focusTrigger: byKeyboard });
  if (changed) list.spec.pick(choice.id);
}

function onMenuClick(e: MouseEvent): void {
  e.stopPropagation();
  const list = open;
  const target =
    e.target instanceof Element ? e.target.closest<HTMLButtonElement>(".dd-opt") : null;
  if (!list || !target) return;
  choose(list, list.options.indexOf(target), e.detail === 0);
}

function onMenuHover(e: PointerEvent): void {
  const list = open;
  const target =
    e.target instanceof Element ? e.target.closest<HTMLButtonElement>(".dd-opt") : null;
  if (!list || !target || e.pointerType === "touch") return;
  const i = list.options.indexOf(target);
  if (i >= 0 && i !== list.active && enabled(list, i)) {
    list.options.forEach((option, j) => option.classList.toggle("act", j === i));
    list.active = i;
  }
}

function onOutsidePress(e: PointerEvent): void {
  const list = open;
  if (!list || !(e.target instanceof Node)) return;
  // A press on the button itself is left to its click, which toggles the list.
  if (list.menu.contains(e.target) || list.trigger.contains(e.target)) return;
  closeDropdown();
}

function onKey(e: KeyboardEvent): void {
  const list = open;
  if (!list) return;
  switch (e.code) {
    case "Escape":
      stop(e);
      closeDropdown({ focusTrigger: true });
      return;
    case "ArrowDown":
    case "ArrowRight":
      stop(e);
      step(list, 1);
      return;
    case "ArrowUp":
    case "ArrowLeft":
      stop(e);
      step(list, -1);
      return;
    case "Home":
    case "End": {
      stop(e);
      const order = list.options.map((_, i) => i);
      if (e.code === "End") order.reverse();
      const first = order.find((i) => enabled(list, i));
      if (first !== undefined) setActive(list, first, true);
      return;
    }
    case "Enter":
    case "NumpadEnter":
    case "Space":
      stop(e);
      if (!e.repeat) choose(list, list.active, true);
      return;
    case "Tab":
      // The list closes and Tab goes on to the next control from the button.
      closeDropdown({ immediate: true });
      return;
    default:
  }
}

function onWindowChange(): void {
  if (open) place(open);
}

/** The frame loop: keeps the list on its button while a screen scrolls and closes it when the button is gone. */
function follow(): void {
  const list = open;
  if (!list) return;
  const t = list.trigger;
  if (!t.isConnected || t.getClientRects().length === 0) {
    closeDropdown({ immediate: true });
    return;
  }
  place(list);
  list.frame = requestAnimationFrame(follow);
}

/** Puts the list under the button, or over it when there is more room above. */
function place(list: OpenList): void {
  const { menu, trigger } = list;
  const r = trigger.getBoundingClientRect();
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const key = `${r.left}|${r.top}|${r.width}|${r.height}|${vw}|${vh}`;
  if (key === list.placedKey) return;
  list.placedKey = key;

  menu.style.minWidth = `${Math.round(r.width)}px`;
  menu.style.maxHeight = "";
  const width = menu.offsetWidth;
  const natural = menu.scrollHeight;
  const below = vh - r.bottom - GAP - EDGE;
  const above = r.top - GAP - EDGE;
  const up = natural > below && above > below;
  const room = Math.max(96, up ? above : below);
  menu.style.maxHeight = `${Math.floor(room)}px`;
  const height = Math.min(natural, room);
  const rtl = getComputedStyle(trigger).direction === "rtl";
  // The list lines up with the button's end edge and grows towards the middle of the screen.
  const left = Math.min(
    Math.max(EDGE, rtl ? r.left : r.right - width),
    Math.max(EDGE, vw - width - EDGE),
  );
  const top = up ? r.top - GAP - height : r.bottom + GAP;
  menu.style.left = `${Math.round(left)}px`;
  menu.style.top = `${Math.round(top)}px`;
  menu.style.transformOrigin = `${rtl ? "left" : "right"} ${up ? "bottom" : "top"}`;
  menu.classList.toggle("up", up);
}
