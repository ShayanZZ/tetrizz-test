/**
 * Accessibility glue between the page and the pure rules in `core/a11y-names.ts`.
 *
 * The menus are built from string templates in many files, so instead of editing every template
 * one observer watches the menu overlays and windows and, after each change, does three things:
 *
 * 1. Names the controls a screen reader would otherwise read as "minus", "plus", "ON": the
 *    steppers, the on/off and cycling buttons ("LABEL: VALUE"), the group reset buttons, the
 *    sliders and fields in a row, the replay speeds. Buttons that are one choice out of several
 *    get `aria-pressed`.
 * 2. Announces the windows that open without taking the keyboard focus (the pause menu, the
 *    result screen, the install offer).
 * 3. Gives the focus back to the control that opened a window when the window closes, but only
 *    when that control is in a menu (see `shouldReturnFocus`).
 *
 * It sets `aria-*` and `data-a11y-name` attributes only, never classes, text or `hidden`, so it
 * cannot trigger itself and cannot change what is drawn.
 */
import {
  cleanLabel,
  cycleName,
  groupResetName,
  resultAnnouncement,
  shouldReturnFocus,
  stepperName,
  type ResultPart,
} from "../core/a11y-names";
import { log } from "../core/logger";
import { announce } from "./announce";

/** Every window and menu overlay whose opening and closing is watched. */
const WINDOWS = [
  "ovStart",
  "ovPause",
  "ovOnlinePause",
  "ovOver",
  "ovCapture",
  "ovBoardView",
  "ovSnap",
  "cfModal",
  "pieceModal",
  "installPop",
] as const;
type WindowId = (typeof WINDOWS)[number];

/** Windows that give the focus back to their opener when they close. */
const RETURNS_FOCUS: ReadonlySet<string> = new Set([
  "cfModal",
  "pieceModal",
  "ovCapture",
  "ovBoardView",
  "ovSnap",
]);

/** Buttons that are one choice of several: the class that marks the chosen one. */
const PRESSED_BY_CLASS: ReadonlyArray<readonly [selector: string, marker: string]> = [
  [".ctrl-tab", "active"],
  [".mp-type-btn", "on"],
  [".mp-dev-btn", "on"],
  [".replay-speed", "active"],
];

const wasShown = new Map<string, boolean>();
const openers = new Map<string, HTMLElement | null>();

/**
 * The control that was clicked last. The menus blur a button right after it is handled (so a later
 * Space or Enter does not press it again), which means that by the time a window opens the focus
 * is already gone; the click itself is the only record of what opened the window.
 */
let lastClick: { el: HTMLElement; at: number } | null = null;

/** How long after a click a window that opens still counts as opened by that click. */
const CLICK_OPENS_MS = 800;

function isShown(el: HTMLElement): boolean {
  return !el.hidden && !el.classList.contains("hidden") && !el.hasAttribute("inert");
}

function isReachable(el: HTMLElement): boolean {
  return (
    el.isConnected && !el.closest("[inert],[hidden],.hidden") && el.getClientRects().length > 0
  );
}

function isDrawn(el: HTMLElement): boolean {
  return el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
}

/**
 * Sets the spoken name of `el`. A name written into the markup by hand is never replaced; one this
 * file wrote earlier is kept up to date (a cycling button's name follows its value).
 */
function nameControl(el: Element, name: string): void {
  if (!name) return;
  const own = (el as HTMLElement).dataset?.a11yName === "1";
  if (el.hasAttribute("aria-label") && !own) return;
  if (el.getAttribute("aria-label") !== name) el.setAttribute("aria-label", name);
  (el as HTMLElement).dataset.a11yName = "1";
}

function setState(el: Element, attribute: string, value: boolean): void {
  const text = value ? "true" : "false";
  if (el.getAttribute(attribute) !== text) el.setAttribute(attribute, text);
}

/** The text of a group title without the text of the buttons inside it. */
function ownText(el: Element): string {
  let text = "";
  el.childNodes.forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) text += node.textContent ?? "";
    // Text the string table fills in sits in a bare marked span (a title that shares its box with a button).
    else if (node instanceof HTMLSpanElement && node.hasAttribute("data-i18n"))
      text += node.textContent ?? "";
  });
  return cleanLabel(text);
}

/** Names the controls in every settings row under `root`. */
function labelRows(root: ParentNode): void {
  root.querySelectorAll(".step").forEach((row) => {
    const label = cleanLabel(row.querySelector(".lb")?.textContent);
    if (!label) return;
    row.querySelectorAll("button[data-d]").forEach((button) => {
      const delta = Number((button as HTMLElement).dataset.d);
      nameControl(button, stepperName(label, delta < 0 ? "decrease" : "increase"));
    });
    row.querySelectorAll("button.rst").forEach((button) => {
      nameControl(button, stepperName(label, "reset"));
    });
    row.querySelectorAll("input, select, textarea").forEach((field) => {
      if (field.getAttribute("type") === "hidden") return;
      nameControl(field, label);
    });
    // The visible text of these buttons is their value (ON, OFF, a choice), so the name is
    // "LABEL: VALUE" and follows the text; a name without the visible text would fail WCAG 2.5.3.
    row.querySelectorAll("button.tgl").forEach((button) => {
      nameControl(button, cycleName(label, button.textContent));
    });
  });
}

/** Names the small controls that are not part of a settings row. */
function labelLoose(root: ParentNode): void {
  root.querySelectorAll(".grp-title").forEach((title) => {
    const name = groupResetName(ownText(title));
    title.querySelectorAll("button.grp-reset").forEach((button) => nameControl(button, name));
  });
  root.querySelectorAll("canvas.m-logo-cv").forEach((canvas) => {
    if (canvas.getAttribute("aria-hidden") !== "true") canvas.setAttribute("aria-hidden", "true");
  });
  root.querySelectorAll(".replay-speed").forEach((button) => {
    nameControl(button, `Speed ${cleanLabel(button.textContent)}`);
  });
  for (const [selector, marker] of PRESSED_BY_CLASS) {
    root.querySelectorAll(selector).forEach((button) => {
      setState(button, "aria-pressed", button.classList.contains(marker));
    });
  }
}

/** Names the controls under `root` that have no spoken name of their own. */
export function labelControls(root: ParentNode = document): void {
  labelRows(root);
  labelLoose(root);
}

/** The text of the element with this id, or "" when it is missing or not drawn. */
function drawnText(id: string): string {
  const el = document.getElementById(id);
  return el && isDrawn(el) ? (el.textContent ?? "") : "";
}

function resultLine(): string {
  const parts: ResultPart[] = [
    { label: "Score", value: drawnText("finalScore") },
    { label: "", value: drawnText("bestLine") },
    { label: "", value: drawnText("vsFinal") },
    { label: drawnText("fLinesK"), value: drawnText("fLines") },
    { label: drawnText("fTimeK"), value: drawnText("fTime") },
  ];
  return resultAnnouncement(document.getElementById("overTitle")?.textContent ?? "", parts);
}

function openedLine(id: WindowId, el: HTMLElement): string {
  if (id === "ovPause" || id === "ovOnlinePause") return el.getAttribute("aria-label") ?? "";
  if (id === "ovOver") return resultLine();
  if (id === "installPop") {
    const title = cleanLabel(document.getElementById("ipopTitle")?.textContent);
    const sub = cleanLabel(document.getElementById("ipopSub")?.textContent);
    return [title, sub].filter(Boolean).join(". ");
  }
  return "";
}

function windowOpened(id: WindowId, el: HTMLElement): void {
  if (RETURNS_FOCUS.has(id)) {
    const active = document.activeElement;
    const recent = lastClick && Date.now() - lastClick.at < CLICK_OPENS_MS ? lastClick.el : null;
    openers.set(
      id,
      recent ?? (active instanceof HTMLElement && active !== document.body ? active : null),
    );
  }
  const line = openedLine(id, el);
  if (line) announce(line);
}

function windowClosed(id: WindowId, el: HTMLElement): void {
  if (!RETURNS_FOCUS.has(id)) return;
  const opener = openers.get(id) ?? null;
  openers.delete(id);
  const active = document.activeElement;
  const facts = {
    hadOpener: !!opener,
    openerConnected: !!opener && opener.isConnected,
    openerReachable: !!opener && isReachable(opener),
    openerInMenu: !!opener && !!opener.closest(".overlay, .cf-modal, .ipop-wrap"),
    focusLost: !active || active === document.body || el.contains(active),
  };
  if (opener && shouldReturnFocus(facts)) {
    try {
      opener.focus({ preventScroll: true });
    } catch (error) {
      log.debug("ui/a11y.windowClosed", error);
    }
  }
}

/** Looks at every watched window, reports each one that opened or closed, then names controls. */
function sync(): void {
  for (const id of WINDOWS) {
    const el = document.getElementById(id);
    if (!el) continue;
    const shown = isShown(el);
    const before = wasShown.get(id);
    wasShown.set(id, shown);
    if (before === undefined || before === shown) continue;
    if (shown) windowOpened(id, el);
    else windowClosed(id, el);
  }
  labelControls(document);
}

/**
 * Starts watching. Called once at boot, after the menus exist. The first pass records which
 * windows are open now (no announcements) and names the controls that are there.
 */
export function startA11y(): void {
  document.addEventListener(
    "click",
    (event) => {
      const hit = event.target instanceof Element ? event.target : null;
      const control = hit?.closest("button, input, select, textarea, a[href], [tabindex]");
      lastClick = control instanceof HTMLElement ? { el: control, at: Date.now() } : null;
    },
    true,
  );
  sync();
  const observer = new MutationObserver(() => {
    try {
      sync();
    } catch (error) {
      log.debug("ui/a11y.sync", error);
    }
  });
  const menus: MutationObserverInit = { childList: true, subtree: true, characterData: true };
  const flags: MutationObserverInit = {
    attributes: true,
    attributeFilter: ["class", "hidden", "inert"],
  };
  for (const id of WINDOWS) {
    const el = document.getElementById(id);
    if (!el) continue;
    observer.observe(el, { ...menus, ...flags });
  }
  // The replay bar changes its time text on every frame; only its state classes matter here.
  const bar = document.getElementById("replayControls");
  if (bar) observer.observe(bar, { ...flags, subtree: true });
}
