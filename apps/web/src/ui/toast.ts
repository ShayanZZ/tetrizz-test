/**
 * The page's one transient message: a short line near the bottom of the screen that fades out on
 * its own. Everything that wants to tell the player "done" or "not possible" without stopping them
 * (a board saved, an update applied, nothing to export) goes through {@link toast}; anything the
 * player must answer goes through the confirm window in `ui/confirm.ts`.
 */

import { announce } from "./announce";

/** How long a message stays fully visible before it starts to fade, in milliseconds. */
const TOAST_MS = 2600;

let hideTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Shows `message` in the toast, replacing any message already showing and restarting the timer.
 * The element is created on first use and reused afterwards.
 */
export function toast(message: string): void {
  let element = document.getElementById("tzToast");
  if (!element) {
    element = document.createElement("div");
    element.id = "tzToast";
    element.className = "tz-toast";
    // The drawn toast is silent for screen readers; `announce` says the message once instead.
    element.setAttribute("aria-hidden", "true");
    document.body.appendChild(element);
  }
  announce(message);
  element.textContent = message;
  element.classList.add("show");
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => element.classList.remove("show"), TOAST_MS);
}
