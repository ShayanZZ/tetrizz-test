// @ts-nocheck
/** Gamepad polling and the handlers of the on-screen buttons. */
import { softMs } from "../core/config";
import { bindingsState } from "./bindings";
import { game, recomputeSoft } from "../game/state";
import { fx } from "../engine/engine";
import { $ } from "../ui/layout";
import { tryRotate } from "../render/render";
import {
  confirmMenu,
  doHold,
  gameState,
  handleBack,
  hardDrop,
  menuOpen,
  softInstant,
  softStep,
} from "../game/game";
import { kbNavDir } from "../ui/menus";
import { activateFocus, activeLayer, layerBack, navigate } from "../ui/focus-layers";
import { cancelPending, capture } from "../ui/settings";
import { cfButtons, cfIsOpen, cfNav, closeCf } from "../ui/confirm";
import {
  fireDown,
  fireUp,
  mpFireDown,
  mpFireUp,
  mpTouchOwner,
  pressDir,
  releaseDir,
} from "../ui/controls";
import { MP, versusLobbyState } from "../versus/lobby";
import { stHardDrop, stHold, stPressDir, stReleaseDir, stRotate } from "../versus/stations";
import { onlineSessionState } from "../net/online-session";
import { closeDropdown, dropdownConfirm, dropdownMove, isDropdownOpen } from "../ui/dropdown";

const gamepadState = {
  /** Per pad (its place in the list of connected pads): buttons and stick directions seen at the last poll, and the menu repeat. */
  pads: {},
  /** What the last poll did with the pads: "match" for the players of a versus match, "menu" for everything else. */
  mode: "",
  _gpAcc: 0,
};

const GP_DAS = 250,
  GP_ARR = 90,
  /** How often the pads are read outside play, in ms; short enough that a quick tap is not missed. */
  GP_MENU_POLL = 33;

/**
 * Starts the button history again when the pads change job (a match starts, the pause menu opens).
 * Otherwise the history is as old as the last time that job ran, and a button that is still held
 * from the moment of the switch, such as the Start that paused the match, counts as a new press.
 */
function setPollMode(mode) {
  if (gamepadState.mode === mode) return;
  gamepadState.mode = mode;
  gamepadState.pads = {};
  MP.padPrev = {};
}

/** The saved state of a pad, or null when it has just been created (its first poll only records what is held). */
function padState(k, gp) {
  const s = gamepadState.pads[k];
  if (s && s.b.length === gp.buttons.length) return s;
  gamepadState.pads[k] = {
    b: gp.buttons.map((x) => x.pressed),
    a: [0, 0],
    hold: { dir: "", t: 0, acc: 0 },
  };
  return null;
}

const stickDir = (gp, ai) => {
  const v = gp.axes[ai] || 0;
  return v > 0.5 ? 1 : v < -0.5 ? -1 : 0;
};

function gpNav(dir) {
  const layer = activeLayer();
  if (isDropdownOpen()) {
    dropdownMove(dir);
  } else if (cfIsOpen()) {
    cfNav(dir === "left" || dir === "up" ? -1 : 1);
  } else if (layer) {
    gameState.kbNavActive = true;
    navigate(layer, dir);
  } else if (menuOpen()) {
    gameState.kbNavActive = true;
    kbNavDir(dir);
  }
}

function mpPollPads(pads) {
  if (onlineSessionState.isSpectator !== undefined && onlineSessionState.isSpectator) return;
  for (let k = 0; k < pads.length; k++) {
    const gp = pads[k];
    const owner = MP.stations.find((st) => {
      const c = versusLobbyState.vs.players[st.slot];
      return !st.isBot && c.type === "user" && c.dev === "pad" + k;
    });
    if (!owner) continue;
    const prev = MP.padPrev[k];
    if (!prev || prev.b.length !== gp.buttons.length) {
      MP.padPrev[k] = { b: gp.buttons.map((x) => x.pressed), a: [0, 0] };
      continue;
    }
    for (let i = 0; i < gp.buttons.length; i++) {
      const p = gp.buttons[i].pressed,
        w = prev.b[i];
      prev.b[i] = p;
      if (p && !w) {
        const act = bindingsState.reverse["p:b" + i];
        if (act) mpFireDown(owner, act);
      } else if (!p && w) {
        const act = bindingsState.reverse["p:b" + i];
        if (act) mpFireUp(owner, act);
      }
    }
    for (let ai = 0; ai < 2; ai++) {
      const v = gp.axes[ai] || 0;
      const dir = v > 0.5 ? 1 : v < -0.5 ? -1 : 0;
      const pd = prev.a[ai];
      if (dir !== pd) {
        if (pd !== 0) {
          const act = bindingsState.reverse["p:a" + ai + ":" + pd];
          if (act) mpFireUp(owner, act);
        }
        if (dir !== 0) {
          const act = bindingsState.reverse["p:a" + ai + ":" + dir];
          if (act) mpFireDown(owner, act);
        }
        prev.a[ai] = dir;
      }
    }
  }
}

/** Rebinding screen: the next button or stick direction of any pad becomes the binding. */
function listenPads(pads) {
  for (let k = 0; k < pads.length; k++) {
    const gp = pads[k];
    const s = padState(k, gp);
    if (!s) continue;
    for (let i = 0; i < gp.buttons.length; i++) {
      const p = gp.buttons[i].pressed,
        w = s.b[i];
      s.b[i] = p;
      if (p && !w && bindingsState.listening && bindingsState.listening.dev === "pad")
        capture({ t: "pad", b: i });
    }
    for (let ai = 0; ai < 2; ai++) {
      const dir = stickDir(gp, ai);
      if (dir !== s.a[ai]) {
        if (dir !== 0 && bindingsState.listening && bindingsState.listening.dev === "pad")
          capture({ t: "pad", axis: ai, dir });
        s.a[ai] = dir;
      }
    }
  }
}

/**
 * One pad outside a versus match. Every pad can steer the menus, windows and the pause menu; only
 * the first pad plays solo, practice and replays.
 */
function menuPollPad(gp, k, elapsed, layer, inUi) {
  const s = padState(k, gp);
  if (!s) return;
  const plays = k === 0;
  for (let i = 0; i < gp.buttons.length; i++) {
    const p = gp.buttons[i].pressed,
      w = s.b[i];
    s.b[i] = p;
    const isNav = i >= 12 && i <= 15;
    if (isNav && inUi) continue;
    if (p && !w) {
      if (isDropdownOpen()) {
        if (i === 0 || i === 9) dropdownConfirm();
        else if (i === 1) closeDropdown({ focusTrigger: true });
      } else if (cfIsOpen()) {
        if (i === 0 || i === 9) {
          const ae = document.activeElement;
          if (ae && cfButtons().indexOf(ae) >= 0) ae.click();
          else $("cfOk").click();
        } else if (i === 1) {
          if (bindingsState.pending) cancelPending();
          else closeCf();
        }
      } else if (layer) {
        gameState.kbNavActive = true;
        if (i === 0 || i === 9) activateFocus(layer);
        else if (i === 1) layerBack(layer);
      } else if (menuOpen()) {
        gameState.kbNavActive = true;
        if (i === 0 || i === 9) confirmMenu();
        else if (i === 1) handleBack();
        else if (plays) {
          const act = bindingsState.reverse["p:b" + i];
          if (act) fireDown(act);
        }
      } else if (game.state !== "playing" && (i === 0 || i === 9)) confirmMenu();
      else if (plays) {
        const act = bindingsState.reverse["p:b" + i];
        if (act) fireDown(act);
      }
    } else if (!p && w && plays) {
      const act = bindingsState.reverse["p:b" + i];
      if (act) fireUp(act);
    }
  }
  if (plays) {
    for (let ai = 0; ai < 2; ai++) {
      const dir = stickDir(gp, ai);
      const prev = s.a[ai];
      if (dir !== prev) {
        if (prev !== 0) {
          const act = bindingsState.reverse["p:a" + ai + ":" + prev];
          if (act) fireUp(act);
        }
        if (dir !== 0) {
          const act = bindingsState.reverse["p:a" + ai + ":" + dir];
          if (act) fireDown(act);
        }
        s.a[ai] = dir;
      }
    }
  }
  if (!inUi) {
    s.hold = { dir: "", t: 0, acc: 0 };
    return;
  }
  let dir = "";
  if (gp.buttons[12] && gp.buttons[12].pressed) dir = "up";
  else if (gp.buttons[13] && gp.buttons[13].pressed) dir = "down";
  else if (gp.buttons[14] && gp.buttons[14].pressed) dir = "left";
  else if (gp.buttons[15] && gp.buttons[15].pressed) dir = "right";
  if (!dir) {
    const ax = gp.axes[0] || 0,
      ay = gp.axes[1] || 0;
    if (ay < -0.5) dir = "up";
    else if (ay > 0.5) dir = "down";
    else if (ax < -0.5) dir = "left";
    else if (ax > 0.5) dir = "right";
  }
  if (!dir) {
    s.hold = { dir: "", t: 0, acc: 0 };
  } else if (s.hold.dir !== dir) {
    s.hold = { dir, t: 0, acc: 0 };
    gpNav(dir);
  } else {
    // `elapsed` is the time since this pad was last read, so holding a direction repeats at GP_DAS / GP_ARR.
    s.hold.t += elapsed;
    if (s.hold.t >= GP_DAS) {
      s.hold.acc += elapsed;
      while (s.hold.acc >= GP_ARR) {
        s.hold.acc -= GP_ARR;
        gpNav(dir);
      }
    }
  }
}

/** Reads the gamepads; in menus only at a slower rate. Does nothing in edit mode. */
export function pollGamepad(dt) {
  if (game.editMode) return;
  gamepadState._gpAcc += dt;
  const _gpInGame =
    game.state === "playing" || game.state === "countdown" || game.state === "vsround";
  if (!_gpInGame && gamepadState._gpAcc < GP_MENU_POLL) return;
  const elapsed = Math.min(gamepadState._gpAcc, 100);
  gamepadState._gpAcc = 0;
  const pads = [];
  try {
    const gs = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const x of gs) {
      if (x) pads.push(x);
    }
  } catch (_) {
    return;
  }
  if (
    versusLobbyState.vsActive !== undefined &&
    versusLobbyState.vsActive &&
    (game.state === "playing" || game.state === "countdown")
  ) {
    setPollMode("match");
    mpPollPads(pads);
    return;
  }
  setPollMode("menu");
  if (!pads.length) {
    gamepadState.pads = {};
    return;
  }
  if (bindingsState.listening) {
    listenPads(pads);
    return;
  }
  const layer = activeLayer();
  const inUi = menuOpen() || cfIsOpen() || !!layer;
  for (let k = 0; k < pads.length; k++) menuPollPad(pads[k], k, elapsed, layer, inUi);
}

function ownerForBar(el) {
  if (versusLobbyState.vsActive === undefined || !versusLobbyState.vsActive || !MP.stations.length)
    return null;
  if (el && el.id === "touch2") {
    const st = MP.stations[1];
    if (st && !st.isBot) return st;
  }
  if (document.body.classList.contains("splitMob")) {
    const st = MP.stations[0];
    if (st && !st.isBot) return st;
  }
  return mpTouchOwner();
}

/** Gives each on-screen button bar the colour of the player it controls. */
export function tintTouchBars(): void {
  for (const id of ["touch", "touch2"]) {
    const el = document.getElementById(id);
    const color = ownerForBar(el)?.color;
    if (color) el?.style.setProperty("--pc", color);
    else el?.style.removeProperty("--pc");
  }
}

/** Press of an on-screen button, routed to the solo game or to the station that owns the bar. */
export function btnDown(a, barEl) {
  if (onlineSessionState.isSpectator !== undefined && onlineSessionState.isSpectator) return;
  if (versusLobbyState.vsActive !== undefined && versusLobbyState.vsActive) {
    const st = ownerForBar(barEl);
    if (st) {
      switch (a) {
        case "r180":
          stRotate(st, 2);
          break;
        case "ccw":
          stRotate(st, -1);
          break;
        case "cw":
          stRotate(st, 1);
          break;
        case "hold":
          stHold(st);
          break;
        case "hard":
          stHardDrop(st);
          break;
        case "soft":
          mpFireDown(st, "softDrop");
          break;
        case "left":
          stPressDir(st, -1);
          break;
        case "right":
          stPressDir(st, 1);
          break;
      }
    }
    return;
  }
  switch (a) {
    case "r180":
      if (game.state === "playing") tryRotate(2);
      break;
    case "ccw":
      if (game.state === "playing") tryRotate(-1);
      break;
    case "cw":
      if (game.state === "playing") tryRotate(1);
      break;
    case "hold":
      doHold();
      break;
    case "hard":
      hardDrop();
      break;
    case "soft":
      game.btnSoft = true;
      recomputeSoft();
      if (game.state === "playing") {
        if (softMs() === 0) softInstant();
        else softStep();
      }
      break;
    case "left":
      if (game.state === "playing") pressDir(-1);
      break;
    case "right":
      if (game.state === "playing") pressDir(1);
      break;
  }
}

/** Release of an on-screen button. */
export function btnUp(a, barEl) {
  if (versusLobbyState.vsActive !== undefined && versusLobbyState.vsActive) {
    const st = ownerForBar(barEl);
    if (st) {
      if (a === "soft") mpFireUp(st, "softDrop");
      else if (a === "left") stReleaseDir(st, -1);
      else if (a === "right") stReleaseDir(st, 1);
    }
    return;
  }
  if (a === "soft") {
    game.btnSoft = false;
    recomputeSoft();
  } else if (a === "left") {
    releaseDir(-1);
    fx.tx = 0;
  } else if (a === "right") {
    releaseDir(1);
    fx.tx = 0;
  }
}
