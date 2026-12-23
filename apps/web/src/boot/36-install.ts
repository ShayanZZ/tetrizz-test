// @ts-nocheck
import { clock } from "../core/clock";
import { onEvent } from "../core/events";
import {
  DISMISS_ACKNOWLEDGED_DAYS,
  DISMISS_CLOSED_DAYS,
  parseDismissedUntil,
  shouldOfferInstall,
} from "../core/install-prompt";
import { log } from "../core/logger";
import { storage } from "../core/storage";
import { setDVH } from "../core/config";
import { game } from "../game/state";
import { $, layout } from "../ui/layout";
import { clearSession, openOverlay, syncContinueBtn } from "../game/game";
import { frame } from "../ui/screens";
import { onlineSessionState } from "../net/online-session";
import { isStandalone, replayState } from "../replay/replay";
import {
  closeInstallPop,
  fillInstallPop,
  installDismiss,
  installPopShown,
  openInstallPop,
  runInstallFlow,
} from "../ui/install";

/** Startup: the install button and the offer to install after a finished game. */

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  replayState._installEvt = e;
  const b = $("installBtn");
  if (b) b.style.display = "";
  if (installPopShown()) fillInstallPop();
});

window.addEventListener("appinstalled", () => {
  replayState._installEvt = null;
  const b = $("installBtn");
  if (b) b.style.display = "none";
  closeInstallPop();
});

document.addEventListener("click", (e) => {
  if (e.target && e.target.id === "installPop") {
    closeInstallPop();
    installDismiss(DISMISS_CLOSED_DAYS);
    return;
  }
  const t = e.target.closest ? e.target.closest("button") : null;
  if (!t) return;
  if (t.id === "ipopInstall") {
    if (replayState._installEvt) runInstallFlow();
    else {
      closeInstallPop();
      installDismiss(DISMISS_ACKNOWLEDGED_DAYS);
    }
    return;
  }
});

if (isStandalone()) {
  const _ib = $("installBtn");
  if (_ib) _ib.style.display = "none";
}

/**
 * How long after a game ends the install offer waits: the result screen opens 1.5 s after the
 * game ends, and the player gets a moment with it before anything covers it.
 */
const INSTALL_OFFER_DELAY_MS = 2600;

/** True when a finished game's result screen is the only thing showing and the player is idle. */
function resultsAreShowing() {
  if (game.state !== "over" || game.editMode) return false;
  const open = document.querySelectorAll(".overlay:not(.hidden)");
  if (open.length !== 1 || open[0].id !== "ovOver") return false;
  if (document.querySelector(".cf-modal:not([hidden])")) return false;
  const focus = document.activeElement;
  return !(focus && (/^(INPUT|TEXTAREA|SELECT)$/.test(focus.tagName) || focus.isContentEditable));
}

function offerInstallIfDue() {
  if (installPopShown()) return;
  let saved = null;
  try {
    saved = storage.get("tetris_ipop");
  } catch (_) {
    log.debug("boot/36-install.offer", _);
  }
  const due = shouldOfferInstall({
    standalone: isStandalone(),
    inRoom: !!(
      onlineSessionState.onlineRoomId ||
      onlineSessionState.isOnlineGame ||
      onlineSessionState.isLanMode ||
      onlineSessionState.isSpectator ||
      replayState._autoRoom
    ),
    dismissedUntil: parseDismissedUntil(saved),
    now: clock.wall(),
    resultsShowing: resultsAreShowing(),
  });
  if (due) openInstallPop();
}

let installOfferTimer;

function scheduleInstallOffer() {
  clearTimeout(installOfferTimer);
  installOfferTimer = setTimeout(offerInstallIfDue, INSTALL_OFFER_DELAY_MS);
}

/** A new game or match covers the offer: it is closed and counts as "not now". */
function withdrawInstallOffer() {
  clearTimeout(installOfferTimer);
  if (!installPopShown()) return;
  closeInstallPop();
  installDismiss(DISMISS_CLOSED_DAYS);
}

onEvent("gameOver", scheduleInstallOffer);
onEvent("vsMatchEnd", scheduleInstallOffer);
onEvent("startCountdown", withdrawInstallOffer);
onEvent("vsStartMatch", withdrawInstallOffer);

requestAnimationFrame((ts) => {
  game.lastTs = ts;
  requestAnimationFrame(frame);
});

setTimeout(function () {
  setDVH();
  layout();
}, 350);

if (replayState._autoRoom) clearSession();

openOverlay($("ovStart"));

syncContinueBtn();

(function () {
  const rows = [...document.querySelectorAll(".lib-row")];
  function fit(r) {
    r.classList.remove("split");
    let over = false;
    r.querySelectorAll(".menu-btn").forEach((b) => {
      if (b.scrollWidth > b.clientWidth + 1) over = true;
    });
    if (over) r.classList.add("split");
  }
  if (typeof ResizeObserver === "function") {
    const ro = new ResizeObserver((es) => es.forEach((e) => fit(e.target)));
    rows.forEach((r) => ro.observe(r));
  }
  addEventListener("resize", () => rows.forEach(fit));
  rows.forEach(fit);
})();

document.addEventListener("click", (e) => {
  const b = e.target.closest && e.target.closest("[data-nbstep]");
  if (!b) return;
  const p = b.dataset.nbstep.split(":"),
    inp = $(p[0] === "W" ? "nbW" : "nbH");
  if (!inp) return;
  const mn = +inp.min || 4,
    mx = +inp.max || 40;
  inp.value = Math.max(mn, Math.min(mx, (parseInt(inp.value, 10) || mn) + +p[1]));
});
