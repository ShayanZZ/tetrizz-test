// @ts-nocheck
/**
 * Keyboard and gamepad movement for every screen and window.
 *
 * The page has one menu overlay at a time (`bindingsState.openOverlayEl`, its active screen) and a
 * few windows that sit apart from it: the piece chooser, the install dialog and the three Board
 * Library screens. {@link activeLayer} names the window on top, and {@link navigate} moves the
 * focus inside any root (a window or a menu screen) by arrow key or d-pad, using
 * `core/focus-geometry.ts` to pick the control. The mark on the focused control is `.kb-focus`
 * (set through `setKbFocus`) and, for Tab, `:focus-visible`; both are drawn in `styles/28-focus.css`.
 */
import { bindingsState } from "../input/bindings";
import { gameState, handleBack, menuOpen, setKbFocus } from "../game/game";
import { nudgeValue, pickNeighbour, stepIndex } from "../core/focus-geometry";
import { cfIsOpen } from "./confirm";
import { $ } from "./layout";

const FOCUSABLE = 'button, input:not([type="hidden"]), select, textarea, a[href], [role="button"]';

/** Windows that sit apart from the menu overlay, topmost first. */
const LAYER_IDS = ["pieceModal", "installPop", "ovSnap", "ovBoardView", "ovCapture"];

/** The window on top (an element from `LAYER_IDS`) or null. The confirm window is not one: it has its own keys. */
export function activeLayer() {
  for (const id of LAYER_IDS) {
    const el = $(id);
    if (!el) continue;
    const shown = id === "pieceModal" ? !el.hidden : !el.classList.contains("hidden");
    if (shown) return el;
  }
  return null;
}

/** The controls in `root` that can take the focus now, in page order. */
export function focusablesIn(root) {
  return [...root.querySelectorAll(FOCUSABLE)].filter(
    (el) => !el.disabled && !el.closest("[hidden],[inert]") && el.getClientRects().length > 0,
  );
}

/** The control a first arrow press lands on: the primary button, else the first one that is not BACK. */
function defaultIn(els) {
  return (
    els.find((b) => b.classList.contains("primary")) ||
    els.find((b) => b.tagName === "BUTTON" && !b.classList.contains("back-btn")) ||
    els[0]
  );
}

/** The control with the focus: the one the browser has focused, else the one last marked by the arrows. */
function currentIndex(els) {
  const i = els.indexOf(document.activeElement);
  return i >= 0 ? i : els.indexOf(gameState.kbFocusEl);
}

function reveal(el) {
  try {
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
  } catch {
    /* a detached element cannot scroll; nothing to do */
  }
}

function focusEl(el) {
  gameState.kbNavActive = true;
  setKbFocus(el);
  reveal(el);
}

/**
 * Left or right on a slider or a drop-down changes its value instead of moving the focus.
 * Returns true when the control took the key.
 */
export function adjustControl(el, dir, big = false) {
  if (dir !== "left" && dir !== "right") return false;
  if (el.tagName === "INPUT" && el.type === "range") {
    const min = parseFloat(el.min || "0");
    const max = parseFloat(el.max || "100");
    const step = parseFloat(el.step || "1");
    const next = nudgeValue(parseFloat(el.value), dir, min, max, step, big);
    if (String(next) !== el.value) {
      el.value = String(next);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }
    return true;
  }
  if (el.tagName === "SELECT") {
    const j = Math.min(
      el.options.length - 1,
      Math.max(0, el.selectedIndex + (dir === "right" ? 1 : -1)),
    );
    if (j !== el.selectedIndex) {
      el.selectedIndex = j;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }
    return true;
  }
  return false;
}

/** Moves the focus inside `root` towards `dir` ("up", "down", "left", "right"). Returns false when `root` has no control. */
export function navigate(root, dir, big = false) {
  gameState._ptrInput = false;
  const els = focusablesIn(root);
  if (!els.length) return false;
  const i = currentIndex(els);
  if (i < 0) {
    focusEl(defaultIn(els));
    return true;
  }
  if (adjustControl(els[i], dir, big)) {
    focusEl(els[i]);
    return true;
  }
  const boxes = els.map((el) => el.getBoundingClientRect());
  let to = pickNeighbour(boxes, i, dir);
  if (to < 0) to = stepIndex(els.length, i, dir);
  focusEl(els[to]);
  return true;
}

/** Moves one control forward (`step` 1) or back (`step` -1) in page order, wrapping (Tab and Shift+Tab). */
export function navigateLinear(root, step) {
  gameState._ptrInput = false;
  const els = focusablesIn(root);
  if (!els.length) return false;
  const i = currentIndex(els);
  focusEl(els[stepIndex(els.length, i, step > 0 ? "down" : "up")]);
  return true;
}

/**
 * Presses the focused control if it is inside `root`. A text field is entered instead of pressed.
 * Returns false when nothing in `root` has the focus, so a stray Enter does nothing.
 */
export function activateFocus(root) {
  const el = gameState.kbFocusEl;
  if (!el || !el.isConnected || el.disabled || (root && !root.contains(el))) return false;
  gameState.kbNavActive = true;
  if (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && isTextType(el.type))) el.focus();
  else el.click();
  return true;
}

function isTextType(type) {
  return /^(text|search|email|url|password|)$/.test(type || "");
}

/** Closes `layer` the way its own Escape handling does. */
export function layerBack(layer) {
  if (layer.id === "installPop") {
    // A click on the backdrop is "not now" for a day (boot/36-install.ts).
    layer.click();
    return;
  }
  if (layer.id === "pieceModal") {
    handleBack();
    return;
  }
  // The Board Library screens answer Escape in capture-phase listeners (boot/14, boot/16).
  window.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }),
  );
}

const DIR_OF_CODE = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };

/**
 * A key pressed while a window from `LAYER_IDS` is on top. Returns true when it was handled; keys
 * it does not know (letters, the game's own bindings) go on to the rest of the keyboard handler.
 */
export function layerKey(e, layer) {
  const dir = DIR_OF_CODE[e.code];
  if (dir) {
    e.preventDefault();
    navigate(layer, dir, e.shiftKey);
    return true;
  }
  if (e.repeat) return false;
  if (e.code === "Tab") {
    e.preventDefault();
    navigateLinear(layer, e.shiftKey ? -1 : 1);
    return true;
  }
  if (e.code === "Escape" && (layer.id === "installPop" || layer.id === "pieceModal")) {
    e.preventDefault();
    layerBack(layer);
    return true;
  }
  if (e.code === "Enter" || e.code === "Space") {
    if (activateFocus(layer)) {
      e.preventDefault();
      return true;
    }
  }
  return false;
}

/** The root that arrow keys move inside right now: the window on top, else the open menu screen, else null. */
export function navRoot() {
  const layer = activeLayer();
  if (layer) return layer;
  if (menuOpen()) return bindingsState.openOverlayEl.querySelector(".menu-screen.active");
  return null;
}

/**
 * A key pressed while a text field or slider has the focus. The field keeps its own keys (typing,
 * the cursor), except: up and down leave it, left and right move a slider, and Escape leaves a
 * text field (a second Escape then goes back). Returns true when the key was handled.
 */
export function fieldKey(e) {
  if (e.ctrlKey || e.metaKey || e.altKey || cfIsOpen()) return false;
  const root = navRoot();
  const el = e.target;
  if (!root || !el || !root.contains(el)) return false;
  const isRange = el.tagName === "INPUT" && el.type === "range";
  const isText = el.tagName === "INPUT" && isTextType(el.type);
  if (!isRange && !isText) return false;
  const dir = DIR_OF_CODE[e.code];
  if (dir === "up" || dir === "down") {
    e.preventDefault();
    navigate(root, dir);
    return true;
  }
  if (isRange && (dir === "left" || dir === "right")) {
    e.preventDefault();
    focusEl(el);
    adjustControl(el, dir, e.shiftKey);
    return true;
  }
  if (e.code === "Escape" && !e.repeat) {
    e.preventDefault();
    if (isText) el.blur();
    else {
      const layer = activeLayer();
      if (layer) layerBack(layer);
      else handleBack();
    }
    return true;
  }
  return false;
}
