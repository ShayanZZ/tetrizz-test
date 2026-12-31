/**
 * The player's options and what hangs on them: loading, saving and cancelling options, the score
 * list, the mode choice, the key bindings screen and the background pieces.
 */
// @ts-nocheck
import { clock } from "../core/clock";
import { fxRandom } from "../core/random";
import { PIECES } from "@tetrizz/core";
import { storage } from "../core/storage";
import { perfState } from "../core/metrics";
import { log } from "../core/logger";
import { escapeHtml } from "../core/escape";
import { netConfig } from "../net/net-config";
import { backendChoices, effectiveBackendChoice, parseBackendChoice } from "../net/backend-choice";
import {
  BLOCK_FINISHES,
  BLOCK_SHAPES,
  HAS_PATH2D,
  HID,
  MOBILE,
  MODE_SET,
  MOTION_MODES,
  isReducedMotion,
  SDF_OPTS,
  SPRINT_LINES,
  clamp,
  colsForMode,
  configState,
  visForMode,
} from "../core/config";
import { CANVAS_THEMES, COLOR_THEMES, applyColorTheme, themeState } from "../render/theme";
import {
  ACTIONS,
  ACTION_MAP,
  bindingsState,
  descKey,
  devOf,
  fillMissing,
  freshBindings,
  prettyDesc,
  rebuildReverse,
  saveBindings,
} from "../input/bindings";
import { GESTURE_ACTS, game } from "../game/state";
import { voice } from "../engine/engine";
import { $, applyGeometry, layout, layoutState, savePractice } from "./layout";
import { drawHold, drawNexts, drawThemePreview, invalidateCellCache } from "../render/render";
import { fmtStamp, fmtTimeP } from "./format-text";
import { render } from "./screens";
import { MP, versusLobbyState } from "../versus/lobby";
import { onlineSessionState } from "../net/online-session";
import { renderHandlingPresets } from "./settings-io";
import {
  applyStatic,
  formatInt,
  formatNumber,
  formatTrimmed,
  onLocaleChange,
  t,
  tPlain,
} from "../i18n";
import {
  backendLabel,
  colorThemeLabel,
  finishLabel,
  gestureLabel,
  ghostLabel,
  motionLabel,
  onOff,
  shapeLabel,
} from "./option-labels";
import { LIMITS } from "../core/limits";

/**
 * The options as they were when the options screen opened, and the time gathered towards the next
 * background piece.
 */
export const settingsState = {
  optsSnapshot: null,
  floaterAcc: 0,
};

/** Stores every option. */
export function saveOpts() {
  try {
    storage.set("tetris_das", configState.DAS);
    storage.set("tetris_arr", configState.ARR);
    storage.set("tetris_sdf", configState.sdfIdx);
    storage.set("tetris_fx", configState.fxStrength);
    storage.set("tetris_clearfx", configState.clearFx);
    storage.set("tetris_boardflash", configState.boardFlash);
    storage.set("tetris_grid", configState.gridVis);
    storage.set("tetris_blockshape", configState.blockShape);
    storage.set("tetris_blockstyle", configState.blockStyle);
    storage.set("tetris_colortheme", configState.colorTheme);
    storage.set("tetris_vol", game.volume);
    storage.set("tetris_musicvol", game.musicVolume);
    storage.set("tetris_mouse", bindingsState.mouseEnabled ? "1" : "0");
    storage.set("tetris_mousesteer", bindingsState.mouseSteerOn ? "1" : "0");
    storage.set("tetris_ghost", bindingsState.ghostMode);
    storage.set("tetris_ghostOpacity", bindingsState.ghostOpacity);
    storage.set("tetris_bg", bindingsState.bgEnabled ? "1" : "0");
    storage.set("tetris_motion", configState.motion);
    storage.set("tetris_online_backend", configState.onlineBackend);
    storage.set("tetris_adaptive", perfState.adaptive ? "1" : "0");
    storage.set("tetris_touchbtns", bindingsState.touchBtnsOn ? "1" : "0");
    storage.set("tetris_swipe", bindingsState.swipeOn ? "1" : "0");
    storage.set("tetris_swipesens", configState.swipeSens);
    storage.set("tetris_gestures", JSON.stringify(game.gestures));
  } catch (_) {
    log.debug("ui/settings.saveOpts", _);
  }
}

/** Stores the options, the key bindings and the practice setup. */
export function saveAll() {
  saveOpts();
  saveBindings();
  savePractice();
}

/** The current options as one string, for comparing and restoring. */
export function snapOpts() {
  return JSON.stringify({
    DAS: configState.DAS,
    ARR: configState.ARR,
    sdfIdx: configState.sdfIdx,
    fxStrength: configState.fxStrength,
    clearFx: configState.clearFx,
    boardFlash: configState.boardFlash,
    gridVis: configState.gridVis,
    blockShape: configState.blockShape,
    blockStyle: configState.blockStyle,
    colorTheme: configState.colorTheme,
    volume: game.volume,
    musicVolume: game.musicVolume,
    mouseEnabled: bindingsState.mouseEnabled,
    mouseSteerOn: bindingsState.mouseSteerOn,
    ghostMode: bindingsState.ghostMode,
    bgEnabled: bindingsState.bgEnabled,
    gestures: game.gestures,
    motion: configState.motion,
    onlineBackend: configState.onlineBackend,
    adaptive: perfState.adaptive,
  });
}

/** Whether an option has changed since the snapshot was taken. */
export function optsDirty() {
  return !!settingsState.optsSnapshot && snapOpts() !== settingsState.optsSnapshot;
}

/** Puts the options back to the snapshot, for leaving the screen without saving. */
export function restoreOpts() {
  if (!settingsState.optsSnapshot) return;
  try {
    const s = JSON.parse(settingsState.optsSnapshot);
    configState.DAS = s.DAS;
    configState.ARR = s.ARR;
    configState.sdfIdx = s.sdfIdx;
    configState.fxStrength = s.fxStrength;
    configState.clearFx = s.clearFx;
    configState.boardFlash = s.boardFlash;
    configState.gridVis = s.gridVis;
    configState.blockShape = s.blockShape;
    configState.blockStyle = s.blockStyle;
    game.volume = s.volume;
    game.musicVolume = s.musicVolume ?? 50;
    bindingsState.mouseEnabled = s.mouseEnabled;
    bindingsState.mouseSteerOn = s.mouseSteerOn;
    bindingsState.ghostMode =
      s.ghostMode === "off" || s.ghostMode === "gray" || s.ghostMode === "color"
        ? s.ghostMode
        : s.ghostGray === false
          ? "color"
          : s.ghostGray === true
            ? "gray"
            : bindingsState.ghostMode;
    bindingsState.bgEnabled = s.bgEnabled;
    game.gestures = s.gestures;
    configState.motion = s.motion ?? "auto";
    configState.onlineBackend = parseBackendChoice(s.onlineBackend);
    perfState.adaptive = s.adaptive ?? true;
    applyColorTheme(configState.colorTheme);
    invalidateCellCache();
    if (bindingsState.mouseEnabled) {
      fillMissing(bindingsState.bindings);
      rebuildReverse();
    }
    syncToggles();
    refreshOpts();
    updateVolUI();
    drawHold();
    drawNexts();
    drawThemePreview();
    render();
  } catch (_) {
    log.debug("ui/settings.restoreOpts", _);
  }
}

/**
 * Reads the stored options at start, keeping each within its limits and converting values that
 * older versions stored.
 */
export function loadSettings() {
  try {
    const d = parseInt(storage.get("tetris_das"));
    if (!isNaN(d)) configState.DAS = clamp(d, LIMITS.das.min, LIMITS.das.max);
    const a = parseInt(storage.get("tetris_arr"));
    if (!isNaN(a)) configState.ARR = clamp(a, LIMITS.arr.min, LIMITS.arr.max);
    const s = parseInt(storage.get("tetris_sdf"));
    if (!isNaN(s)) configState.sdfIdx = clamp(s, 0, SDF_OPTS.length - 1);
    const fv = parseInt(storage.get("tetris_fx"));
    if (!isNaN(fv)) configState.fxStrength = clamp(fv, LIMITS.fx.min, LIMITS.fx.max);
    const cf = parseInt(storage.get("tetris_clearfx"));
    if (!isNaN(cf)) configState.clearFx = clamp(cf, LIMITS.clearFx.min, LIMITS.clearFx.max);
    const bf = parseInt(storage.get("tetris_boardflash"));
    if (!isNaN(bf))
      configState.boardFlash = clamp(bf, LIMITS.boardFlash.min, LIMITS.boardFlash.max);
    const gv = parseInt(storage.get("tetris_grid"));
    if (!isNaN(gv)) configState.gridVis = clamp(gv, LIMITS.grid.min, LIMITS.grid.max);
    const _sws = parseInt(storage.get("tetris_swipesens"));
    if (!isNaN(_sws))
      configState.swipeSens = clamp(_sws, LIMITS.swipeSens.min, LIMITS.swipeSens.max);
    const bshStored = storage.get("tetris_blockshape");
    if (bshStored && BLOCK_SHAPES.includes(bshStored)) configState.blockShape = bshStored;
    const bsOld = storage.get("tetris_blockstyle");
    if (bsOld) {
      if (BLOCK_FINISHES.includes(bsOld)) configState.blockStyle = bsOld;
      else if (["rounded", "square", "flat"].includes(bsOld)) {
        configState.blockShape = bsOld;
        configState.blockStyle = "matt";
      } else if (["bevel", "glossy", "glassy"].includes(bsOld)) {
        configState.blockShape = "rounded";
        configState.blockStyle = bsOld;
      }
    }
    if (configState.blockShape === "flat" && !HAS_PATH2D) configState.blockShape = "rounded";
    const vv = parseInt(storage.get("tetris_vol"));
    game.volume = isNaN(vv) ? 80 : clamp(vv, 0, 100);
    const mv = parseInt(storage.get("tetris_musicvol"));
    game.musicVolume = isNaN(mv) ? 50 : clamp(mv, 0, 100);
    const mm = storage.get("tetris_mouse");
    bindingsState.mouseEnabled = mm === null ? !MOBILE.matches : mm === "1";
    bindingsState.mouseSteerOn = storage.get("tetris_mousesteer") !== "0";
    {
      const _g = storage.get("tetris_ghost");
      bindingsState.ghostMode =
        _g === "off" || _g === "gray" || _g === "color" ? _g : _g === "0" ? "color" : "gray";
    }
    const _gov = parseInt(storage.get("tetris_ghostOpacity"));
    if (!isNaN(_gov))
      bindingsState.ghostOpacity = clamp(_gov, LIMITS.ghostOpacity.min, LIMITS.ghostOpacity.max);
    bindingsState.bgEnabled = storage.get("tetris_bg") !== "0";
    {
      const motion = storage.get("tetris_motion");
      configState.motion = motion === "on" || motion === "off" ? motion : "auto";
    }
    configState.onlineBackend = parseBackendChoice(storage.get("tetris_online_backend"));
    perfState.adaptive = storage.get("tetris_adaptive") !== "0";
    bindingsState.touchBtnsOn = storage.get("tetris_touchbtns") !== "0";
    bindingsState.swipeOn = storage.get("tetris_swipe") !== "0";
    game.muted = storage.get("tetris_muted") === "1";
    try {
      const gg = JSON.parse(storage.get("tetris_gestures"));
      if (gg && typeof gg === "object") {
        for (const k in GESTURE_ACTS) {
          if (GESTURE_ACTS[k].includes(gg[k])) game.gestures[k] = gg[k];
        }
      }
    } catch (_) {
      log.debug("ui/settings.loadSettings", _);
    }
  } catch (_) {
    log.debug("ui/settings.loadSettings#2", _);
  }
}

/** Writes the current values into the option steppers and their toggles. */
export function refreshOpts() {
  document.querySelectorAll(".step[data-s]").forEach((st) => {
    const s = st.dataset.s;
    const val = st.querySelector(".val");
    if (!val || val.querySelector("input")) return;
    if (s === "das") val.textContent = formatTrimmed(configState.DAS, 3);
    else if (s === "arr") val.textContent = formatTrimmed(configState.ARR, 3);
    else if (s === "sdf") {
      const f = SDF_OPTS[configState.sdfIdx];
      val.textContent = f === Infinity ? "∞" : formatInt(f);
    } else if (s === "fx")
      val.textContent =
        configState.fxStrength > 0
          ? formatTrimmed(configState.fxStrength, 3)
          : tPlain("common.off");
    else if (s === "clearFx")
      val.textContent =
        configState.clearFx > 0 ? formatTrimmed(configState.clearFx, 3) : tPlain("common.off");
    else if (s === "boardFlash")
      val.textContent =
        configState.boardFlash > 0
          ? formatTrimmed(configState.boardFlash, 3)
          : tPlain("common.off");
    else if (s === "grid") val.textContent = formatTrimmed(configState.gridVis, 3);
    else if (s === "swipeSens") val.textContent = formatTrimmed(configState.swipeSens, 3);
    else if (s === "ghostOpacity") val.textContent = formatTrimmed(bindingsState.ghostOpacity, 3);
  });
  updateVolUI();
  syncToggles();
  renderHandlingPresets();
}

/** Shows the online backend pick only when the build has more than one backend to pick from. */
export function syncOnlineBackendToggle() {
  const cfg = netConfig.current;
  const offered = backendChoices(cfg).length > 0;
  document.querySelectorAll<HTMLElement>("[data-netgrp]").forEach((el) => {
    el.style.display = offered ? "" : "none";
  });
  const shown = effectiveBackendChoice(cfg, configState.onlineBackend);
  document.querySelectorAll("[data-netbackend]").forEach((b) => {
    b.textContent = backendLabel(shown);
  });
}

/** Writes the current state into the toggle buttons of the options. */
export function syncToggles() {
  document.querySelectorAll("[data-ghost]").forEach((b) => {
    b.textContent = ghostLabel(bindingsState.ghostMode);
    b.classList.toggle("off", bindingsState.ghostMode === "off");
  });
  document.querySelectorAll("[data-bg]").forEach((b) => {
    b.textContent = onOff(bindingsState.bgEnabled);
    b.classList.toggle("off", !bindingsState.bgEnabled);
  });
  document.querySelectorAll("[data-motion]").forEach((b) => {
    b.textContent = motionLabel(configState.motion);
    b.classList.toggle("off", configState.motion === "off");
  });
  syncOnlineBackendToggle();
  document.querySelectorAll("[data-adaptive]").forEach((b) => {
    b.textContent = onOff(perfState.adaptive);
    b.classList.toggle("off", !perfState.adaptive);
  });
  document.querySelectorAll("[data-mouse]").forEach((b) => {
    b.textContent = onOff(bindingsState.mouseEnabled);
    b.classList.toggle("off", !bindingsState.mouseEnabled);
  });
  document.querySelectorAll("[data-mousesteer]").forEach((b) => {
    b.textContent = onOff(bindingsState.mouseSteerOn);
    b.classList.toggle("off", !bindingsState.mouseSteerOn);
  });
  document.querySelectorAll("[data-blockshape]").forEach((b) => {
    b.textContent = shapeLabel(configState.blockShape);
  });
  document.querySelectorAll("[data-blockstyle]").forEach((b) => {
    b.textContent = finishLabel(configState.blockStyle);
  });
  document.querySelectorAll("[data-colortheme]").forEach((b) => {
    b.textContent = colorThemeLabel(configState.colorTheme);
  });
  document.querySelectorAll("[data-gesture]").forEach((b) => {
    b.textContent = gestureLabel(game.gestures[b.dataset.gesture]);
  });
  document.querySelectorAll("[data-touchbtns]").forEach((b) => {
    b.textContent = onOff(bindingsState.touchBtnsOn);
    b.classList.toggle("off", !bindingsState.touchBtnsOn);
  });
  document.querySelectorAll("[data-swipeges]").forEach((b) => {
    b.textContent = onOff(bindingsState.swipeOn);
    b.classList.toggle("off", !bindingsState.swipeOn);
  });
}

/** Redraws everything that shows the blocks after the shape, finish or colour theme changed. */
function redrawBlocks() {
  refreshOpts();
  drawHold();
  drawNexts();
  drawThemePreview();
  render();
}

/**
 * Picks the block shape and redraws the blocks. Ignores a shape that is unknown or that this
 * browser cannot draw.
 */
export function setBlockShape(id: string) {
  if (!BLOCK_SHAPES.includes(id) || (id === "flat" && !HAS_PATH2D)) return;
  configState.blockShape = id;
  invalidateCellCache();
  redrawBlocks();
}

/** Picks the block finish and redraws the blocks. */
export function setBlockStyle(id: string) {
  if (!BLOCK_FINISHES.includes(id)) return;
  configState.blockStyle = id;
  invalidateCellCache();
  redrawBlocks();
}

/** Picks the colour theme and redraws the blocks. */
export function setColorTheme(id: string) {
  if (!COLOR_THEMES.includes(id)) return;
  applyColorTheme(id);
  redrawBlocks();
}

/** Picks how the ghost piece is shown, and stores it. */
export function setGhostMode(id: string) {
  if (id !== "off" && id !== "gray" && id !== "color") return;
  bindingsState.ghostMode = id;
  saveOpts();
  syncToggles();
  render();
}

/** Picks how much the page moves. */
export function setMotionMode(id: string) {
  if (!MOTION_MODES.includes(id)) return;
  configState.motion = id;
  syncToggles();
  syncBg();
}

/** Picks the online backend, within what this site's configuration offers. */
export function setOnlineBackend(id: string) {
  configState.onlineBackend = effectiveBackendChoice(netConfig.current, parseBackendChoice(id));
  syncToggles();
}

/** Shows the volume on every volume slider and label. */
export function updateVolUI() {
  document.querySelectorAll(".vol-slider").forEach((s) => {
    s.value = game.volume;
    s.style.setProperty("--fill", game.volume + "%");
  });
  document.querySelectorAll(".vol-val").forEach((b) => {
    b.textContent = formatInt(game.volume);
  });
}

/** Follows the volume slider while it is dragged. */
export function onVolInput(e) {
  game.volume = clamp(+e.target.value, 0, 100);
  updateVolUI();
}

/** Plays a short tone when the slider is let go, so that the new volume can be heard. */
export function onVolChange() {
  voice(660, 0.08, "sine", 0.05, { filter: 3000 });
}

function loadScores() {
  try {
    const a = JSON.parse(storage.get("tetris_scores"));
    return Array.isArray(a) ? a : [];
  } catch (e) {
    log.debug("loadScores", e);
    return [];
  }
}

/** Adds the finished game to the stored scores; practice and versus games are not kept. */
export function saveScoreEntry() {
  if (configState.mode === "practice" || configState.mode === "vsbot") return;
  const a = loadScores();
  a.push({
    d: new Date().toISOString(),
    m: configState.mode,
    s: game.score,
    l: game.lines,
    lv: game.level,
    t: Math.round(game.playMs),
  });
  while (a.length > 300) a.shift();
  try {
    storage.set("tetris_scores", JSON.stringify(a));
  } catch (_) {
    log.debug("ui/settings.saveScoreEntry", _);
  }
}

/** The best stored score of a mode (in sprint, the fastest finished run), or null. */
export function bestFor(m) {
  if (m === "practice" || m === "vsbot") return null;
  const a = loadScores().filter((e) => e.m === m);
  if (!a.length) return null;
  if (m === "sprint") {
    const done = a.filter((e) => e.l >= SPRINT_LINES);
    if (!done.length) return null;
    done.sort((x, y) => x.t - y.t);
    return done[0];
  }
  a.sort((x, y) => y.s - x.s);
  return a[0];
}

/** Draws the stored scores of mode `m` into every score list; practice shows the endless ones. */
export function renderScoreList(m) {
  if (m === "practice") m = "endless";
  document
    .querySelectorAll("[data-scoretab]")
    .forEach((b) => b.classList.toggle("active", b.dataset.scoretab === m));
  const lists = document.querySelectorAll(".scoreList");
  if (!lists.length) return;
  let a = loadScores().filter((e) => e.m === m);
  if (m === "sprint") a.sort((x, y) => y.l - x.l || x.t - y.t);
  else a.sort((x, y) => y.s - x.s);
  a = a.slice(0, 10);
  const html = a.length
    ? a
        .map((e, i) => {
          let main, extra;
          if (m === "sprint") {
            main =
              e.l >= SPRINT_LINES ? fmtTimeP(e.t) : tPlain("scores.lines", { n: formatInt(e.l) });
            extra = tPlain(e.l >= SPRINT_LINES ? "scores.sprintCleared" : "scores.sprintDnf");
          } else if (m === "ultra") {
            main = formatNumber(e.s);
            extra = tPlain("scores.lines", { n: formatInt(e.l) });
          } else {
            main = formatNumber(e.s);
            extra = tPlain("scores.levelLines", { level: formatInt(e.lv), lines: formatInt(e.l) });
          }
          return `<div class="srow${i === 0 ? " gold" : ""}"><span class="rk">${formatInt(i + 1)}</span><span class="sm"><span class="sv">${main}</span><span class="sd">${fmtStamp(e.d, "-")}</span></span><span class="sx">${extra}</span></div>`;
        })
        .join("")
    : `<div class="dev-note">${t("scores.empty")}</div>`;
  lists.forEach((el) => {
    el.innerHTML = html;
  });
}

/** Deletes all stored scores and redraws what showed them. */
export function clearScores() {
  try {
    storage.remove("tetris_scores");
  } catch (_) {
    log.debug("ui/settings.clearScores", _);
  }
  const tab = document.querySelector("[data-scoretab].active");
  renderScoreList(tab ? tab.dataset.scoretab : configState.mode);
  updateModeCards();
}

/** Switches between the light and dark theme and stores the choice. */
export function setTheme(t) {
  try {
    storage.set("tetris_theme", t);
  } catch (_) {
    log.debug("ui/settings.setTheme", _);
  }
  document.documentElement.dataset.theme = t;
  themeState.cvTheme = CANVAS_THEMES[t] || CANVAS_THEMES.dark;
  document.documentElement.style.colorScheme = "dark light";
  const tc = document.querySelector('meta[name="theme-color"]');
  if (tc) tc.content = t === "light" ? "#c2cfdc" : "#151c42";
  const csMeta = document.querySelector('meta[name="color-scheme"]');
  if (csMeta) csMeta.content = "dark light";
}

/** Shows the practice buttons of the pause and game over screens only in practice. */
export function syncPracticeButtons() {
  const show = configState.mode === "practice";
  const p = $("pausePracticeBtn");
  if (p) p.style.display = show ? "" : "none";
  const o = $("overPracticeBtn");
  if (o) o.style.display = show ? "" : "none";
}

/**
 * Adapts the pause and game over screens to versus and online games, where their buttons differ.
 */
export function syncVsButtons() {
  const online = onlineSessionState.isOnlineGame !== undefined && onlineSessionState.isOnlineGame;
  const show = configState.mode === "vsbot" || online;
  const p = $("pauseVsBtn");
  if (p) p.style.display = show ? "" : "none";
  const o = $("overVsBtn");
  if (o) o.style.display = show ? "" : "none";
  const ov = $("ovOver");
  if (ov) {
    const again = ov.querySelector('[data-nav="again"]');
    if (again) again.style.display = online ? "none" : "";
  }

  const _og = ov.querySelector(".over-grid");
  const _sr = $("saveReplayBtn");
  if (_og && _sr) {
    if (show) {
      const _vb = $("overVsBtn");
      _og.insertBefore(_sr, _vb ? _vb.nextSibling : null);
    } else {
      const _mc = _og.querySelector('[data-nav="menu"]');
      _og.insertBefore(_sr, _mc ? _mc.nextSibling : _og.firstChild);
    }
  }
}

/** Makes `m` the game mode: sets the board size, stores the choice and updates the screen. */
export function selectMode(m) {
  if (!MODE_SET.has(m)) return;
  configState.mode = m;
  configState.COLS = colsForMode(m);
  configState.VIS = visForMode(m);
  configState.ROWS = configState.VIS + HID;
  applyGeometry();
  try {
    storage.set("tetris_mode", m);
  } catch (_) {
    log.debug("ui/settings.selectMode", _);
  }
  updateModeCards();
  syncPracticeButtons();
  syncVsButtons();
  requestAnimationFrame(layout);
  window.dispatchEvent(new Event("resize"));
}

/** Writes the best result on each mode card. */
export function updateModeCards() {
  document.querySelectorAll(".mode-card").forEach((c) => {
    const m = c.dataset.mode;
    const el = c.querySelector(".mc-best");
    if (!el) return;
    if (m === "practice") {
      el.textContent = tPlain("modes.custom");
      return;
    }
    const b = bestFor(m);
    el.textContent = b
      ? tPlain("modes.best", {
          value: m === "sprint" ? fmtTimeP(b.t) : formatNumber(b.s),
        })
      : tPlain("modes.bestNone");
  });
}

const PROMPT_KEY = {
  key: "controls.pressKey",
  mouse: "controls.clickAnywhere",
  pad: "controls.pressPad",
};

/** Waits for the next key, button or click to bind it to the action `id` on the device `dev`. */
export function startListen(id, dev) {
  bindingsState.listening = { id, dev };
  bindingsState.pending = null;
  renderBindLists();
}

/** Stops waiting for an input to bind. */
export function cancelListen() {
  bindingsState.listening = null;
  renderBindLists();
}

function afterBind(desc) {
  if (desc.t === "mouse" && !bindingsState.mouseEnabled) bindingsState.mouseEnabled = true;
  rebuildReverse();
  saveBindings();
  syncToggles();
}

/**
 * Takes the input the player pressed while a binding was waited for. An input already used by
 * another action is held until the player confirms moving it.
 */
export function capture(desc) {
  if (!bindingsState.listening) return;
  const dev = devOf(desc);
  if (dev !== bindingsState.listening.dev) return;
  const id = bindingsState.listening.id;
  const k = descKey(desc);
  bindingsState.lastBindAt = clock.now();
  if (bindingsState.bindings[id].some((d) => descKey(d) === k)) {
    cancelListen();
    return;
  }
  const from = [];
  for (const a of ACTIONS) {
    if (a.id === id) continue;
    if (bindingsState.bindings[a.id].some((d) => descKey(d) === k)) from.push(a);
  }
  if (from.length) {
    bindingsState.pending = { id, desc, from };
    bindingsState.listening = null;
    renderBindLists();
    return;
  }
  bindingsState.bindings[id].push(desc);
  afterBind(desc);
  bindingsState.listening = null;
  renderBindLists();
}

/** Moves the held input to the new action, taking it from the others. */
export function confirmPending() {
  if (!bindingsState.pending) return;
  const { id, desc, from } = bindingsState.pending;
  for (const a of from)
    bindingsState.bindings[a.id] = bindingsState.bindings[a.id].filter(
      (d) => descKey(d) !== descKey(desc),
    );
  bindingsState.bindings[id].push(desc);
  afterBind(desc);
  bindingsState.pending = null;
  renderBindLists();
}

/** Drops the held input and leaves the bindings as they were. */
export function cancelPending() {
  bindingsState.pending = null;
  renderBindLists();
}

/** Removes one input from an action. */
export function removeBinding(id, k) {
  bindingsState.bindings[id] = bindingsState.bindings[id].filter((d) => descKey(d) !== k);
  rebuildReverse();
  saveBindings();
  renderBindLists();
}

/** Puts the inputs of one action back to their defaults. */
export function resetAction(id) {
  const fb = freshBindings();
  bindingsState.bindings[id] = fb[id];
  rebuildReverse();
  saveBindings();
  renderBindLists();
}

/** Shows a message on the key bindings screen for a few seconds. */
export function showNote(m) {
  document.querySelectorAll("[data-bindnote]").forEach((e) => {
    e.textContent = m;
  });
  clearTimeout(bindingsState.noteT);
  bindingsState.noteT = setTimeout(() => {
    if (!bindingsState.pending)
      document.querySelectorAll("[data-bindnote]").forEach((e) => {
        e.textContent = "";
      });
  }, 3500);
}

/**
 * Shows a message for a few seconds in the note lines named `where`, or in all of them except the
 * board list's.
 */
export function showEditNote(m, where) {
  document
    .querySelectorAll(
      where ? '[data-editnote="' + where + '"]' : '[data-editnote]:not([data-editnote="list"])',
    )
    .forEach((e) => {
      e.textContent = m;
    });
  clearTimeout(bindingsState.editNoteT);
  bindingsState.editNoteT = setTimeout(() => {
    document.querySelectorAll("[data-editnote]").forEach((e) => {
      e.textContent = "";
    });
  }, 2600);
}

/**
 * Draws the key bindings screen; does nothing while it is not in view and no input is being bound.
 */
export function renderBindLists() {
  if (bindingsState.menuView !== "controls" && !bindingsState.listening && !bindingsState.pending)
    return;
  ["key", "mouse", "pad"].forEach((dev) => {
    const html = ACTIONS.map((a) => {
      const list = bindingsState.bindings[a.id].filter((d) => devOf(d) === dev);
      const chips = list
        .map(
          (d) =>
            `<span class="bchip">${escapeHtml(prettyDesc(d))}<button class="rm" type="button" data-act="${a.id}" data-k="${descKey(d)}" data-i18n-attr="title:controls.remove">×</button></span>`,
        )
        .join("");
      const listeningHere =
        bindingsState.listening &&
        bindingsState.listening.id === a.id &&
        bindingsState.listening.dev === dev;
      const add = listeningHere
        ? `<span class="listening">${t(PROMPT_KEY[dev])}<button class="cancellisten" type="button" data-i18n-attr="title:controls.cancelListen">×</button></span>`
        : `<button class="addbind" type="button" data-act="${a.id}" data-i18n-attr="title:controls.addBinding">+</button>`;
      const rst = `<button class="rstrow" type="button" data-act="${a.id}" data-i18n-attr="title:common.resetTip">↺</button>`;
      return `<div class="bindrow" data-act="${a.id}"><span class="bl">${t(a.labelKey)}</span><span class="bchips">${chips}${add}${rst}</span></div>`;
    }).join("");
    document.querySelectorAll('.bindList[data-dev="' + dev + '"]').forEach((el) => {
      el.innerHTML = html;
      applyStatic(el);
    });
  });
  const m = $("cfModal");
  if (m) {
    if (bindingsState.pending) {
      $("cfOk").textContent = tPlain("controls.moveItHere");
      $("cfCancel").textContent = tPlain("common.cancel");
      $("cfStay").hidden = true;
      m.hidden = false;
      $("cfText").innerHTML = t("controls.conflict", {
        key: prettyDesc(bindingsState.pending.desc),
        actions: bindingsState.pending.from.map((a) => tPlain(a.labelKey)).join(", "),
        action: tPlain(ACTION_MAP[bindingsState.pending.id].labelKey),
      });
    } else if (!bindingsState.confirmCb) m.hidden = true;
  }
}

const FLOATER_INTERVAL = 3000;

const activeTypes = new Set();

const floaterRects = [];

const floaterMax = () => (MOBILE.matches ? 3 : 7);

const floaterSize = () => (MOBILE.matches ? (7 + fxRandom() * 6) | 0 : (15 + fxRandom() * 14) | 0);

function pieceBounds(t) {
  const cs = PIECES[t].cells[0];
  let x0 = 9,
    x1 = -9,
    y0 = 9,
    y1 = -9;
  cs.forEach(([x, y]) => {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  });
  return { w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

function freeZones() {
  const vww = innerWidth,
    vhh = innerHeight;
  const hb = layoutState.headerEl.getBoundingClientRect().bottom;
  if (game.state !== "playing" && game.state !== "countdown" && game.state !== "vsround")
    return [{ x: 0, y: hb, w: vww, h: vhh - hb }];
  const tb = $("touch");
  const barBottom = getComputedStyle(tb).display !== "none" ? tb.getBoundingClientRect().top : vhh;
  if (barBottom - hb < 24) return [];
  const cell = layoutState.wrap.clientWidth / Math.max(1, configState.COLS);
  const obs = [];
  const addObs = (el, withTop) => {
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    const top = withTop ? Math.min(r.top, r.top - 3 * cell) : r.top;
    obs.push({ x: r.left, y: top, w: r.width, h: r.bottom - top });
  };
  document.querySelectorAll(".col").forEach((el) => addObs(el, false));
  addObs(layoutState.wrap, true);
  if (versusLobbyState.vsActive !== undefined && versusLobbyState.vsActive) {
    document.querySelectorAll("#botWrap,.mpWrap").forEach((el) => {
      if (el !== layoutState.wrap) addObs(el, true);
    });
  }
  const xs = [0, vww],
    ys = [hb, barBottom];
  for (const o of obs) {
    xs.push(clamp(o.x, 0, vww), clamp(o.x + o.w, 0, vww));
    ys.push(clamp(o.y, hb, barBottom), clamp(o.y + o.h, hb, barBottom));
  }
  const ux = [...new Set(xs)].sort((a, b) => a - b),
    uy = [...new Set(ys)].sort((a, b) => a - b);
  const z = [];
  for (let i = 0; i < ux.length - 1; i++)
    for (let j = 0; j < uy.length - 1; j++) {
      const cx0 = ux[i],
        cx1 = ux[i + 1],
        cy0 = uy[j],
        cy1 = uy[j + 1];
      if (cx1 - cx0 < 2 || cy1 - cy0 < 2) continue;
      const mx = (cx0 + cx1) / 2,
        my = (cy0 + cy1) / 2;
      let blocked = false;
      for (const o of obs) {
        if (mx > o.x && mx < o.x + o.w && my > o.y && my < o.y + o.h) {
          blocked = true;
          break;
        }
      }
      if (!blocked) z.push({ x: cx0, y: cy0, w: cx1 - cx0, h: cy1 - cy0 });
    }
  return z;
}

function findFloaterSpot(fw, fh, zones, pad) {
  const good = zones.filter((z) => z.w >= fw + 4 && z.h >= fh + 4);
  if (!good.length) return null;
  let best = null,
    bestScore = -1;
  for (let tries = 0; tries < 30; tries++) {
    const z = good[(fxRandom() * good.length) | 0];
    const x = z.x + fxRandom() * Math.max(0, z.w - fw);
    const y = z.y + fxRandom() * Math.max(0, z.h - fh);
    let ok = true;
    for (const r of floaterRects) {
      if (!(
        x + fw + pad < r.x ||
        r.x + r.w + pad < x ||
        y + fh + pad < r.y ||
        r.y + r.h + pad < y
      )) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    let minDist = 1e9;
    const cx = x + fw / 2,
      cy = y + fh / 2;
    for (const r of floaterRects) {
      const d = Math.hypot(cx - (r.x + r.w / 2), cy - (r.y + r.h / 2));
      if (d < minDist) minDist = d;
    }
    const score = floaterRects.length ? minDist : 1e9;
    if (score > bestScore) {
      bestScore = score;
      best = { x: x, y: y };
    }
  }
  return best;
}

/** Adds drifting background pieces where the screen has free room, never two of one kind. */
export function spawnFloater() {
  if (!bindingsState.bgEnabled || isReducedMotion()) return;
  if (activeTypes.size >= floaterMax()) return;
  const s = floaterSize();
  const avail = [];
  for (let t = 0; t < 7; t++) {
    if (!activeTypes.has(t)) avail.push(t);
  }
  if (!avail.length) return;
  const zones = freeZones();
  const pad = Math.max(10, s * 0.6);
  for (const t of avail) {
    if (activeTypes.size >= floaterMax()) break;
    const b = pieceBounds(t);
    const fw = b.w * s,
      fh = b.h * s;
    const spot = findFloaterSpot(fw, fh, zones, pad);
    if (!spot) continue;
    const x = spot.x,
      y = spot.y;
    const rectRef = { x: x, y: y, w: fw, h: fh };
    floaterRects.push(rectRef);
    const el = document.createElement("div");
    el.className = "fpiece";
    el.style.left = x + "px";
    el.style.top = y + "px";
    el.style.setProperty("--c", PIECES[t].c);
    el.style.setProperty("--d", (13 + fxRandom() * 7).toFixed(1) + "s");
    el.style.setProperty("--op", (0.08 + fxRandom() * 0.05).toFixed(2));
    el.style.setProperty("--dx", ((fxRandom() * 30 - 15) | 0) + "px");
    el.style.setProperty("--dy", (-(16 + fxRandom() * 20) | 0) + "px");
    PIECES[t].cells[0].forEach(([cx, cy]) => {
      const i = document.createElement("i");
      i.style.left = cx * s + "px";
      i.style.top = cy * s + "px";
      i.style.width = s - 2 + "px";
      i.style.height = s - 2 + "px";
      el.appendChild(i);
    });
    document.body.appendChild(el);
    activeTypes.add(t);
    el.addEventListener("animationend", () => {
      el.remove();
      activeTypes.delete(t);
      const _i = floaterRects.indexOf(rectRef);
      if (_i >= 0) floaterRects.splice(_i, 1);
    });
  }
  return;
}

/**
 * Counts the game loop's time and adds a background piece at each interval, unless quality has been
 * lowered.
 */
export function maybeSpawnFloater(dt) {
  if (!bindingsState.bgEnabled || perfState.tier >= 1) return;
  settingsState.floaterAcc += dt;
  if (settingsState.floaterAcc >= FLOATER_INTERVAL) {
    settingsState.floaterAcc -= FLOATER_INTERVAL;
    spawnFloater();
  }
}

/** Removes the background pieces when they are switched off or motion is reduced. */
export function syncBg() {
  if (!bindingsState.bgEnabled || isReducedMotion()) {
    document.querySelectorAll(".fpiece").forEach((e) => e.remove());
    activeTypes.clear();
    floaterRects.length = 0;
  }
}

/** A copy of the running solo game, used for undo and redo and for resuming after a reload. */
export function snapState() {
  return {
    st: game.state === "editing" ? "playing" : game.state,
    board: game.board.map((r) => r.slice()),
    piece: game.piece
      ? { ...game.piece, lastRotate: game.piece.lastRotate ? { ...game.piece.lastRotate } : null }
      : null,
    hold: game.hold,
    holdUsed: game.holdUsed,
    queue: game.queue.slice(),
    score: game.score,
    lines: game.lines,
    level: game.level,
    combo: game.combo,
    maxCombo: game.maxCombo,
    b2bChain: game.b2bChain,
    pieces: game.pieces,
    playMs: game.playMs,
    gravMs: isFinite(game.gravMs) ? game.gravMs : -1,
    gravT: game.gravT,
    practiceNextGarbage: configState.practiceNextGarbage,
    sharedStream:
      versusLobbyState.sharedStream !== undefined
        ? versusLobbyState.sharedStream.slice()
        : undefined,
    playerPtr: versusLobbyState.playerPtr !== undefined ? versusLobbyState.playerPtr : undefined,
    vs: vsSessionSnap(),
  };
}

function vsSessionSnap() {
  if (versusLobbyState.vsActive === undefined || !versusLobbyState.vsActive || !MP.stations.length)
    return undefined;
  if (onlineSessionState.isOnlineGame !== undefined && onlineSessionState.isOnlineGame)
    return undefined;
  if (onlineSessionState.isSpectator !== undefined && onlineSessionState.isSpectator)
    return undefined;
  return {
    submode: versusLobbyState.vs.submode,
    round: versusLobbyState.vsRound,
    wins: MP.wins.slice(0, 4),
    cum: MP.cum.map(function (c) {
      return {
        lines: c.lines,
        pieces: c.pieces,
        ms: c.ms,
        combo: c.combo,
        score: c.score,
        atk: c.atk || 0,
        recv: c.recv || 0,
        lvl: c.lvl || 1,
      };
    }),
    time: versusLobbyState.vsTime,
    qs: MP.qs.map(function (q) {
      return q.map(function (ch) {
        return { holes: ch.holes.slice(), state: ch.state, t0: ch.t0 };
      });
    }),
    ptrs: MP.ptrs.slice(),
    stream: versusLobbyState.sharedStream.slice(),
    lastHole: MP.lastHole.slice(),
    stations: MP.stations.map(function (st) {
      return {
        slot: st.slot,
        board: st.board.map(function (r) {
          return r.slice();
        }),
        piece: st.piece
          ? { t: st.piece.type, r: st.piece.rot, x: st.piece.x, y: st.piece.y }
          : null,
        queue: st.queue.slice(),
        hold: st.hold,
        holdUsed: st.holdUsed ? 1 : 0,
        score: st.score,
        lines: st.lines,
        level: st.level,
        combo: st.combo,
        maxCombo: st.maxCombo,
        b2b: st.b2b,
        pieces: st.pieces,
        sent: st.sent,
        alive: st.alive ? 1 : 0,
        left: st.left ? 1 : 0,
        gravMs: isFinite(st.gravMs) ? st.gravMs : -1,
        gravT: st.gravT,
        timeMs: st.timeMs,
      };
    }),
  };
}

/** Everything this file writes as text (values, score rows, mode cards, binding lists) is written again in the new language. */
onLocaleChange(() => {
  refreshOpts();
  updateModeCards();
  const tab = document.querySelector("[data-scoretab].active");
  if (tab) renderScoreList(tab.dataset.scoretab);
  renderBindLists();
});
