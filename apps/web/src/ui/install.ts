// @ts-nocheck
import { clock } from "../core/clock";
import { DISMISS_INSTALLED_DAYS, dismissedUntilAfter } from "../core/install-prompt";
import { log, swallow } from "../core/logger";
import { storage } from "../core/storage";
import { onLocaleChange, t, tPlain } from "../i18n";
import { $ } from "./layout";
import { isStandalone, replayState } from "../replay/replay";

export function installDismiss(days) {
  try {
    storage.set("tetris_ipop", String(dismissedUntilAfter(clock.wall(), days)));
  } catch (_) {
    log.debug("ui/install.installDismiss", _);
  }
}

export function installPopShown() {
  const el = $("installPop");
  return !!el && !el.classList.contains("hidden");
}

/**
 * Writes the window's text for the way this browser can install: the browser's own prompt (the
 * button starts it), or steps for the player to follow (iPhone, Android, desktop).
 */
export function fillInstallPop() {
  const steps = $("ipopSteps"),
    sub = $("ipopSub"),
    btn = $("ipopInstall");
  if (!steps || !sub || !btn) return;
  steps.classList.remove("show");
  steps.innerHTML = "";
  if (replayState._installEvt) {
    sub.textContent = tPlain("install.subtitle");
    btn.textContent = tPlain("install.button");
    return;
  }
  const ua = navigator.userAgent || "";
  const ios =
    /iphone|ipad|ipod/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  btn.textContent = tPlain("install.gotIt");
  if (ios) {
    sub.textContent = tPlain("install.iosSubtitle");
    steps.innerHTML = t("install.iosSteps");
  } else if (/android/i.test(ua)) {
    sub.textContent = tPlain("install.manualSubtitle");
    steps.innerHTML = t("install.androidSteps");
  } else {
    sub.textContent = tPlain("install.manualSubtitle");
    steps.innerHTML = t("install.desktopSteps");
  }
  steps.classList.add("show");
}

export function openInstallPop() {
  const el = $("installPop");
  if (!el || isStandalone()) return;
  fillInstallPop();
  el.removeAttribute("inert");
  el.classList.remove("hidden");
}

export function closeInstallPop() {
  const el = $("installPop");
  if (!el) return;
  el.classList.add("hidden");
  // A closed dialog must not be readable or reachable: it only fades out.
  el.setAttribute("inert", "");
}

export function runInstallFlow() {
  if (isStandalone()) return;
  if (replayState._installEvt) {
    replayState._installEvt.prompt();
    replayState._installEvt.userChoice
      .then(() => {
        replayState._installEvt = null;
        const b = $("installBtn");
        if (b) b.style.display = "none";
        closeInstallPop();
        installDismiss(DISMISS_INSTALLED_DAYS);
      })
      .catch(swallow("ui/install.promptResult"));
  } else {
    openInstallPop();
  }
}

// The window's text is marked in the markup for the browser's own prompt; a window that is open
// when the language changes is written again for the way this browser installs.
onLocaleChange(() => {
  if (installPopShown()) fillInstallPop();
});
