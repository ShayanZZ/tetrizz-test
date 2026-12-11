// @ts-nocheck
/**
 * The page's one confirm window (`#cfModal`): a question with an OK button, an optional second
 * answer (the cancel button, relabelled when "cancel" is not the right word) and an optional third
 * one that keeps the player where they were. Every destructive action asks through
 * {@link askConfirm}; a message that only needs to be read is shown with {@link showGameAlert}.
 *
 * The callbacks live in `bindingsState` because the click handler in `ui/screens.ts` and the
 * keyboard and gamepad handlers answer the window through them.
 */
import { log } from "../core/logger";
import { tPlain } from "../i18n";
import { bindingsState } from "../input/bindings";
import { $ } from "./layout";

/**
 * Optional parts of a confirm window.
 *
 * - `hideOk` / `hideCancel`: leave a button out.
 * - `cancelLabel`: the cancel button's text (default: the table's CANCEL).
 * - `onCancel`: runs when the cancel button is pressed.
 * - `stayLabel`: shows a third button with this text that closes the window and does nothing.
 */
export interface ConfirmOptions {
  hideOk?: boolean;
  hideCancel?: boolean;
  cancelLabel?: string;
  onCancel?: () => void;
  stayLabel?: string;
}

/** True while the confirm window is showing. */
export function cfIsOpen() {
  return !$("cfModal").hidden;
}

/**
 * Opens the confirm window with `html` as its text (callers escape anything the player typed) and
 * `okLabel` on the OK button. `callback` runs only when OK is pressed.
 */
export function askConfirm(
  html: string,
  okLabel: string,
  callback: () => void,
  extra?: ConfirmOptions,
) {
  extra = extra || {};
  bindingsState.pending = null;
  bindingsState.confirmCb = callback;
  bindingsState.cancelCb = extra.onCancel || null;
  $("cfText").innerHTML = html;
  $("cfOk").textContent = okLabel;
  $("cfOk").hidden = !!extra.hideOk;
  $("cfCancel").textContent = extra.cancelLabel || tPlain("common.cancel");
  $("cfCancel").hidden = !!extra.hideCancel;
  const stay = $("cfStay");
  if (extra.stayLabel) {
    stay.hidden = false;
    stay.textContent = extra.stayLabel;
  } else stay.hidden = true;
  $("cfModal").hidden = false;
  setTimeout(() => {
    try {
      $("cfOk").focus();
    } catch (_) {
      log.debug("ui/confirm.askConfirm", _);
    }
  }, 0);
}

/** Shows `html` in the confirm window with a single OK button. */
export function showGameAlert(html: string) {
  askConfirm(html, tPlain("common.ok"), () => {}, { hideCancel: true });
}

/** Closes the confirm window and forgets its callbacks. */
export function closeCf() {
  bindingsState.confirmCb = null;
  bindingsState.cancelCb = null;
  bindingsState.pending = null;
  $("cfModal").hidden = true;
}

/** The buttons of the confirm window that are showing, in tab order. */
export function cfButtons() {
  return [$("cfOk"), $("cfStay"), $("cfCancel")].filter((b) => b && !b.hidden);
}

/** Moves the focus one button forward (`dir` 1) or back (`dir` -1), wrapping around. */
export function cfNav(dir: number) {
  const bs = cfButtons();
  if (!bs.length) return;
  let i = bs.indexOf(document.activeElement);
  i = i < 0 ? (dir > 0 ? 0 : bs.length - 1) : (i + dir + bs.length) % bs.length;
  try {
    bs[i].focus();
  } catch (_) {
    log.debug("ui/confirm.cfNav", _);
  }
}
