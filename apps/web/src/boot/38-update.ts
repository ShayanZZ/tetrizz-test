// @ts-nocheck
import { clock } from "../core/clock";
import { onEvent } from "../core/events";
import { log, swallow } from "../core/logger";
import { createUpdateFlow } from "../core/update-flow";
import { game } from "../game/state";
import { bindingsState } from "../input/bindings";
import { onlineSessionState } from "../net/online-session";
import { toast } from "../ui/toast";
import { replayState } from "../replay/replay";

/** Startup: applies a new version when a reload would lose nothing. */

const RELOAD_KEY = "tetris_update_at";
/** A tab that reloaded for an update this recently does not apply another one. */
const RELOAD_GAP_MS = 30_000;

/**
 * True when reloading the page would lose nothing: the start menu is the only overlay showing, no
 * dialog is open, no match, replay or editor is running, no room is joined, and the player is not
 * typing or choosing a key.
 */
function pageIsCalm() {
  if (game.state !== "menu" || game.editMode) return false;
  if (onlineSessionState.onlineRoomId || onlineSessionState.leavingRoom) return false;
  if (replayState._autoRoom) return false;
  if (bindingsState.listening || bindingsState.pending) return false;
  const open = document.querySelectorAll(".overlay:not(.hidden)");
  if (open.length !== 1 || open[0].id !== "ovStart") return false;
  if (document.querySelector(".cf-modal:not([hidden])")) return false;
  const focus = document.activeElement;
  if (focus && (/^(INPUT|TEXTAREA|SELECT)$/.test(focus.tagName) || focus.isContentEditable)) {
    return false;
  }
  return true;
}

function reloadedRecently() {
  try {
    const at = parseInt(sessionStorage.getItem(RELOAD_KEY), 10) || 0;
    const now = clock.wall();
    return at > 0 && at <= now && now - at < RELOAD_GAP_MS;
  } catch {
    return false;
  }
}

function reloadForUpdate() {
  try {
    sessionStorage.setItem(RELOAD_KEY, String(clock.wall()));
  } catch (_) {
    log.debug("boot/38-update.reload", _);
  }
  location.reload();
}

function startUpdates(registration) {
  const flow = createUpdateFlow({
    registration,
    container: navigator.serviceWorker,
    isSafe: pageIsCalm,
    reloadedRecently,
    reload: reloadForUpdate,
    notify: toast,
    now: () => clock.wall(),
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (handle) => clearTimeout(handle),
    onError: (scope, error) => log.debug("boot/38-update." + scope, error),
  });
  flow.start();
  void flow.check("launch");
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void flow.check("foreground");
  });
  window.addEventListener("online", () => void flow.check("online"));
  onEvent("updateCheckWanted", () => void flow.check("refused"));
}

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker
    .register("sw.js", { updateViaCache: "none" })
    .then(startUpdates)
    .catch(swallow("boot/install.serviceWorker"));
}
