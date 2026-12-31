/**
 * The screens and the loops that drive them: wiring every menu to the game, the animation frame
 * loop, and the timer that keeps a game going while the page is hidden.
 */
// @ts-nocheck
import { applyStatic } from "../i18n";
import {
  bindingsResetQuestion,
  clearScoresQuestion,
  confirmDeleteAllLabel,
  confirmDeleteLabel,
  confirmLeaveLabel,
  confirmQuitLabel,
  confirmResetLabel,
  confirmRestartLabel,
  keepOneInputNote,
  keepTouchOrSwipeNote,
  leaveToMenuQuestion,
  practiceResetQuestion,
  quitToMenuQuestion,
  restartGameQuestion,
  settingsSavedNote,
  touchPresetDeleteQuestion,
  touchResetQuestion,
  versusResetQuestion,
} from "./screen-text";
import { clock } from "../core/clock";
import {
  createAdaptiveController,
  frameStats,
  perfState,
  recordFrame,
  resetFrameStats,
} from "../core/metrics";
import { randomHole } from "@tetrizz/core";
import { gameRandom } from "../core/random";
import { escapeHtml } from "../core/escape";
import { log } from "../core/logger";
import { storage } from "../core/storage";
import {
  DEFAULTS,
  LOCK_MS,
  MAX_RESETS,
  PRACTICE_DEFAULTS,
  ULTRA_MS,
  clamp,
  configState,
  softMs,
} from "../core/config";
import { emitEvent, isIntercepted } from "../core/events";
import {
  bindingsState,
  fillMissing,
  rebuildReverse,
  resetBindingsForDev,
  saveBindings,
} from "../input/bindings";
import { game, input } from "../game/state";
import { SFX, collide, curCells, emptyRow, fxStep } from "../engine/engine";
import { $, clampPractice, layoutSoon, layoutState, savePractice, shapeRR } from "./layout";
import { checkDanger, movePiece, updateParticlesArr } from "../render/render";
import {
  gameOver,
  gameState,
  goBack,
  lockPiece,
  menuOpen,
  quitToMenu,
  resumeSession,
  setKbFocus,
  showCtrlPage,
  showScreen,
  softInstant,
  startCountdown,
  syncPad,
  tickCountdown,
  toggleMute,
  togglePause,
} from "../game/game";
import { fmtTime, setText, updateStats } from "./menus";
import {
  cancelListen,
  cancelPending,
  clearScores,
  confirmPending,
  maybeSpawnFloater,
  onVolChange,
  onVolInput,
  refreshOpts,
  removeBinding,
  renderBindLists,
  renderScoreList,
  resetAction,
  saveAll,
  saveOpts,
  selectMode,
  setTheme,
  settingsState,
  showEditNote,
  showNote,
  snapOpts,
  startListen,
  syncBg,
  syncToggles,
} from "./settings";
import { askConfirm, closeCf } from "./confirm";
import { handleSettingsIoClick } from "./settings-io";
import { closePieceModal, mirrorBoard } from "../practice/practice";
import {
  capApply,
  capClose,
  capFreeze,
  capFromCamera,
  capFromScreen,
  capNote,
  capOpen,
  capRetake,
  capShowSources,
  capStopStream,
  captureState,
} from "../practice/capture";
import { bvClose, renderBoardList } from "../practice/board-library";
import { fumenExport, fumenImport } from "../practice/fumen";
import {
  activateStepButton,
  refreshPractice,
  replayToPractice,
  stopStepHold,
} from "../practice/snapshot";
import {
  STEP_CONFIRM_MS,
  STEP_MOVE_TOL,
  closeActiveValueEditor,
  openValueEditor,
  stepPress,
  stepPressActivate,
  stepPressReset,
} from "./controls";
import { VS_DEFAULTS } from "./brand";
import {
  clampVs,
  mpAssignDev,
  mpComputeU,
  mpSetType,
  refreshVs,
  saveVs,
  versusLobbyState,
} from "../versus/lobby";
import { mpRender } from "../versus/stations";
import { botControlState } from "../bot/bot-control";
import { vsFrame, vsStartMatch } from "../versus/rounds";
import { pollGamepad } from "../input/gamepad";
import {
  TOUCH_DEFAULT_ORDER,
  applyTouchPreset,
  deleteTouchPreset,
  drawFieldTo,
  handleTouchEditClick,
  renderTouchBars,
  renderTouchEditor,
  renderTouchPresets,
  resetTouchLayout,
  saveTouchOrder,
  saveTouchPreset,
  touchState,
} from "../input/touch";
import { onlineSessionState } from "../net/online-session";
import {
  lanBackToMain,
  lanReturnToLobby,
  lanState,
  leaveLanMode,
  showLanSetupScreen,
} from "../net/lan";
import { netSend } from "../net/transport";
import { initSupabase, leaveOnlineRoom } from "../net/online-lobby";
import { mountLanguagePicker } from "./language-picker";
import { choiceMenuFor } from "./choice-menus";
import { dropdownSpecOf, toggleDropdown } from "./dropdown";
import { backToOnlineLobby, sendOnlineState } from "../net/online-sync";
import {
  downloadReplayFile,
  exitReplay,
  renderReplaysList,
  replayState,
  replayTogglePlay,
  rpEntryData,
  saveReplayAsking,
  startReplay,
  updateReplayUI,
} from "../replay/replay";
import {
  replayDeleteConfirmHtml,
  replayDeleteOkLabel,
  replayNameLabelAttr,
  replayRenamePromptHtml,
  replaySaveOkLabel,
  replaySaveReplayLabel,
  replayTitleText,
} from "../replay/replay-labels";
import { runInstallFlow } from "./install";
import { DIGITS, LIMITS } from "../core/limits";

/** The counters and timers of the frame loops and the tooltip. */
export const screensState = {
  rafCount: 0,
  hiddenTimer: null,
  _hiddenNetLast: 0,
  _hiddenSkip: 0,
  ONLINE_LOBBY_INNER: undefined,
  tipT: null,
};

function handleDas(dt) {
  const d = input.dir;
  if (!d) return;
  if (!(d < 0 ? input.left : input.right)) {
    input.dir = 0;
    return;
  }
  input.dasT += dt;
  if (input.dasT < configState.DAS) return;
  if (configState.ARR === 0) {
    while (movePiece(d)) {}
  } else {
    input.arrT += dt;
    while (input.arrT >= configState.ARR) {
      input.arrT -= configState.ARR;
      if (!movePiece(d)) {
        input.arrT = 0;
        break;
      }
    }
  }
}

/** A random column for the hole of a garbage row, other than `exclude`. */
export function rndHole(exclude) {
  return randomHole(configState.COLS, exclude, gameRandom);
}

/**
 * Pushes `n` garbage rows in from the bottom. `mess` is the percent chance that the hole moves from
 * one row to the next.
 */
export function addGarbage(n, mess) {
  if (n <= 0) return;
  let prevHole = -1;
  for (let i = 0; i < n; i++) {
    const same = prevHole < 0 ? false : gameRandom() > mess / 100;
    const hole = same ? prevHole : rndHole(prevHole);
    prevHole = hole;
    const row = emptyRow();
    for (let x = 0; x < configState.COLS; x++) if (x !== hole) row[x] = 8;
    game.board.shift();
    game.board.push(row);
  }
  checkDanger();
}

function injectGarbage(n, mess) {
  if (n <= 0) return;
  addGarbage(n, mess);
  if (game.piece && collide(curCells(), game.piece.x, game.piece.y)) {
    let guard = 0;
    while (collide(curCells(), game.piece.x, game.piece.y) && guard++ < configState.ROWS + 10)
      game.piece.y--;
    if (collide(curCells(), game.piece.x, game.piece.y)) gameOver();
  }
}

/** Milliseconds until the next timed garbage in practice, drawn between the two set intervals. */
export function randPracticeInterval() {
  const mn = configState.practice.autoIntervalMin,
    mx = configState.practice.autoIntervalMax;
  return (mn + gameRandom() * (mx - mn)) * 1000;
}

function update(dt) {
  game.playMs += dt;
  game.statAcc += dt;
  if (configState.mode === "ultra") {
    if (game.playMs >= ULTRA_MS) {
      game.playMs = ULTRA_MS;
      updateStats();
      gameOver();
      return;
    }
    setText(layoutState.elTime, fmtTime(Math.max(0, ULTRA_MS - game.playMs)));
  }
  if (game.statAcc > 250) {
    game.statAcc = 0;
    updateStats();
  }
  if (configState.mode === "practice" && configState.practice.autoGarbage && game.piece) {
    if (game.playMs >= configState.practiceNextGarbage) {
      const mn = Math.min(configState.practice.autoMin, configState.practice.autoMax),
        mx = Math.max(configState.practice.autoMin, configState.practice.autoMax);
      const n = mn + Math.floor(gameRandom() * (mx - mn + 1));
      if (n > 0) injectGarbage(n, configState.practice.mess);
      configState.practiceNextGarbage = game.playMs + randPracticeInterval();
    }
  }
  if (!game.piece) return;
  if (!collide(curCells(), game.piece.x, game.piece.y + 1)) game.piece.softSounded = false;
  handleDas(dt);
  const sdf = softMs();
  let guard = 0;
  if (input.down) {
    if (sdf === 0) {
      if (!collide(curCells(), game.piece.x, game.piece.y + 1)) softInstant();
    } else {
      game.gravT += dt;
      let moved = 0;
      while (game.gravT >= sdf && guard++ < 240) {
        game.gravT -= sdf;
        if (!collide(curCells(), game.piece.x, game.piece.y + 1)) {
          game.piece.y++;
          game.score++;
          moved++;
          game.piece.lastRotate = null;
        } else {
          game.gravT = 0;
          break;
        }
      }
      if (moved && collide(curCells(), game.piece.x, game.piece.y + 1) && !game.piece.softSounded) {
        game.piece.softSounded = true;
        SFX.soft();
      }
    }
  } else {
    if (!isFinite(game.gravMs)) game.gravT = 0;
    else {
      game.gravT += dt;
      while (game.gravT >= game.gravMs && guard++ < 80) {
        game.gravT -= game.gravMs;
        if (!collide(curCells(), game.piece.x, game.piece.y + 1)) {
          game.piece.y++;
          game.piece.lastRotate = null;
        } else {
          game.gravT = 0;
          break;
        }
      }
    }
  }
  if (collide(curCells(), game.piece.x, game.piece.y + 1)) {
    const unlimited = configState.mode === "practice" && configState.practice.disableLock;
    if (!unlimited && game.piece.lockResets >= MAX_RESETS) lockPiece(false);
    else {
      game.piece.lockT += dt;
      if (game.piece.lockT >= LOCK_MS) lockPiece(false);
    }
  } else game.piece.lockT = 0;
  updateParticlesArr(game.particles, dt / 1000);
}

/** Draws one cell of the ghost piece at the set opacity. */
export function drawGhostCellShape(c, px, py, s, gcol) {
  const gAlpha = bindingsState.ghostOpacity / 100;
  shapeRR(c, px, py, s, s, configState.blockShape);
  c.save();
  c.globalAlpha = gAlpha * 0.4;
  c.fillStyle = gcol;
  c.fill();
  c.restore();
  shapeRR(c, px, py, s, s, configState.blockShape);
  c.save();
  c.globalAlpha = Math.min(1, gAlpha * 1.2);
  c.strokeStyle = gcol;
  c.lineWidth = 2;
  c.stroke();
  c.restore();
}

/** Draws the solo board; skipped while the page is hidden. */
export function render() {
  if (document.hidden) return;
  drawFieldTo(
    layoutState.g,
    game.board,
    game.piece,
    game.particles,
    game.CELL,
    layoutState.vw,
    layoutState.vh + 2 * game.CELL,
    layoutState.wrap.classList.contains("danger"),
    collide,
  );
}

function tick(ts) {
  if (isIntercepted("tick", ts)) return;
  tzTickBody(ts);
  emitEvent("tick", ts);
}

/** Longest simulation step. A longer frame is simulated as several equal steps of at most this. */
const MAX_STEP_MS = 50;
/** Most game time simulated for one drawn frame; slower frames run the game slower than real time. */
const MAX_FRAME_MS = 250;
/**
 * While the page is hidden nothing is drawn and the background timer ticks only every 300 ms, so
 * each tick has to cover its whole interval, in steps as short as a 60 Hz frame: bots do one thing
 * per step, and longer steps would cap how fast they can play.
 */
const HIDDEN_STEP_MS = 1000 / 60;
/** Most game time simulated per tick of the background timer (a late timer is still caught up). */
const MAX_HIDDEN_FRAME_MS = 1000;

/** How many equal steps a frame of `dt` milliseconds is simulated in. */
function stepsFor(dt) {
  const longest = document.hidden ? HIDDEN_STEP_MS : MAX_STEP_MS;
  return dt > longest ? Math.ceil(dt / longest) : 1;
}

function tzTickBody(ts) {
  let dt = ts - game.lastTs;
  if (
    !document.hidden &&
    (game.state === "menu" || (game.state === "over" && !gameState.goTextActive)) &&
    dt < 33
  )
    return;
  game.lastTs = ts;
  const longestFrame = document.hidden ? MAX_HIDDEN_FRAME_MS : MAX_FRAME_MS;
  if (dt > longestFrame) dt = longestFrame;
  if (dt < 0) dt = 0;
  if (layoutState.vw < 2 && (game.state === "playing" || game.state === "countdown"))
    layoutSoon(150);
  const steps = stepsFor(dt);
  const stepMs = dt / steps;
  const versusOn = versusLobbyState.vsActive !== undefined && versusLobbyState.vsActive;
  if (versusOn) {
    for (let i = 0; i < steps; i++) {
      botControlState.thinkSlice = i === 0;
      vsFrame(stepMs, i === steps - 1);
    }
    botControlState.thinkSlice = true;
  }
  if (game.state === "playing") {
    if (!versusOn) {
      for (let i = 0; i < steps && game.state === "playing"; i++) update(stepMs);
      render();
    }
  } else if (game.state === "countdown") {
    for (let i = 0; i < steps && game.state === "countdown"; i++) tickCountdown(stepMs);
    updateParticlesArr(game.particles, dt / 1000);
    if (!versusOn) render();
  } else if (game.state === "editing") render();
  else if (game.state === "vsround") {
    if (!versusOn) render();
  }
  if (
    versusOn &&
    (game.state === "playing" ||
      game.state === "countdown" ||
      game.state === "vsround" ||
      game.state === "over")
  )
    mpRender();
  maybeSpawnFloater(dt);
  pollGamepad(dt);
  fxStep(dt / 1000);
}

const adaptive = createAdaptiveController();
let adaptiveNextCheck = 0;

/** About once a second during play: lowers effects while frames stay slow, restores them when fast. */
function adaptiveStep(now) {
  if (now < adaptiveNextCheck) return;
  adaptiveNextCheck = now + 1000;
  if (!perfState.adaptive) {
    if (perfState.tier !== 0) {
      perfState.tier = 0;
      adaptive.reset();
      resetFrameStats();
    }
    return;
  }
  if (document.hidden || game.state !== "playing") return;
  const stats = frameStats();
  if (stats.frames < 60) return;
  const tier = adaptive.check(stats.medianMs);
  if (tier !== perfState.tier) {
    perfState.tier = tier;
    resetFrameStats();
    log.debug("screens.adaptiveTier", tier, stats.medianMs);
  }
}

/**
 * One turn of the animation frame loop: advances the game, records how long it took and lets the
 * quality adapt. An error is logged and the loop goes on.
 */
export function frame(ts) {
  if (screensState.rafCount > 0) screensState.rafCount--;
  const _fNow = clock.now();
  botControlState._frameGap = _fNow - botControlState._lastFrameTs;
  botControlState._lastFrameTs = _fNow;
  try {
    tick(ts);
  } catch (err) {
    const _n = clock.now();
    if (!frame._eT || _n - frame._eT > 2000) {
      frame._eT = _n;
      console.error("[TetriZZ] frame error:", err);
    }
  }
  botControlState._frameWork = clock.now() - _fNow;
  recordFrame(botControlState._frameGap, botControlState._frameWork);
  adaptiveStep(_fNow);
  if (!document.hidden) {
    screensState.rafCount++;
    requestAnimationFrame(frame);
  }
}

/** Starts the frame loop again if it is not running and the page can be seen. */
export function scheduleVisibleFrame() {
  if (document.hidden) return;
  if (screensState.rafCount === 0) {
    screensState.rafCount = 1;
    requestAnimationFrame(frame);
  }
}

/**
 * Keeps the game running while the page is hidden, where animation frames stop. A timer in a worker
 * (on the page if no worker can start) advances the game, and once a second sends the state and
 * heartbeat of an online room.
 */
export function startHiddenLoop() {
  if (screensState.hiddenTimer) return;
  try {
    const blob = new Blob(["setInterval(()=>postMessage(0),100);"], {
      type: "text/javascript",
    });
    const _blobUrl = URL.createObjectURL(blob);
    screensState.hiddenTimer = new Worker(_blobUrl);
    screensState.hiddenTimer._blobUrl = _blobUrl;
    screensState.hiddenTimer.onmessage = () => {
      if (document.hidden) {
        if (screensState._hiddenSkip < 2) {
          screensState._hiddenSkip++;
          return;
        }
        screensState._hiddenSkip = 0;
        tick(clock.now());
        const _n = clock.wall();
        if (_n - screensState._hiddenNetLast >= 1000) {
          screensState._hiddenNetLast = _n;
          sendOnlineState(true);
          if (onlineSessionState.onlineRoomId)
            netSend("hb", { sender: onlineSessionState.myPlayerId });
        }
      }
    };
  } catch (e) {
    screensState.hiddenTimer = setInterval(() => {
      if (document.hidden) {
        tick(clock.now());
        const _n = clock.wall();
        if (_n - screensState._hiddenNetLast >= 1000) {
          screensState._hiddenNetLast = _n;
          sendOnlineState(true);
          if (onlineSessionState.onlineRoomId)
            netSend("hb", { sender: onlineSessionState.myPlayerId });
        }
      }
    }, 100);
  }
}

/** Ends the hidden-page timer. */
export function stopHiddenLoop() {
  if (!screensState.hiddenTimer) return;
  if (typeof Worker !== "undefined" && screensState.hiddenTimer instanceof Worker) {
    if (screensState.hiddenTimer._blobUrl) {
      try {
        URL.revokeObjectURL(screensState.hiddenTimer._blobUrl);
      } catch (_) {
        log.debug("ui/screens.stopHiddenLoop", _);
      }
    }
    screensState.hiddenTimer.terminate();
  } else {
    clearInterval(screensState.hiddenTimer);
  }
  screensState.hiddenTimer = null;
}

const OPTIONS_INNER = `<div class="sticky-bar"><button class="back-btn" data-back type="button" data-i18n="common.back"></button><span class="bar-title" data-i18n="options.title"></span><span class="bar-right"><button class="save-btn" type="button" data-i18n="options.save"></button></span></div><div class="screen-body"><div class="settings"><div class="grp-title"><span data-i18n="options.audio"></span><button class="grp-reset" data-grp="audio" type="button" data-i18n="options.reset" data-i18n-attr="title:options.resetTip"></button></div><div class="step" data-s="vol"><span class="lb" data-i18n="options.volume" data-i18n-attr="title:options.volumeTip"></span><span class="ctl"><input type="range" class="slider vol-slider" min="0" max="100" step="1"><b class="val vol-val"></b><span class="u">%</span></span></div><div class="step" data-s="music"><span class="lb" data-i18n="options.musicVolume" data-i18n-attr="title:options.musicVolumeTip"></span><span class="ctl"><input type="range" class="slider mu-slider" min="0" max="100" step="1"><b class="val mu-val"></b><span class="u">%</span></span></div><div class="step" data-s="musicbg"><span class="lb" data-i18n="options.musicBackground" data-i18n-attr="title:options.musicBackgroundTip"></span><span class="ctl"><button class="tgl" type="button" data-mubg>OFF</button></span></div><div class="step" data-s="mugenres"><span class="lb" data-i18n="options.musicGenres" data-i18n-attr="title:options.musicGenresTip"></span><span class="ctl"><button class="tgl" type="button" data-mugenres></button></span></div><div class="grp-title"><span data-i18n="options.handling"></span><button class="grp-reset" data-grp="handling" type="button" data-i18n="options.reset" data-i18n-attr="title:options.resetTip"></button></div><div class="step" data-s="das" data-min="${LIMITS.das.min}" data-max="${LIMITS.das.max}"><span class="lb" data-i18n="options.das" data-i18n-attr="title:options.dasTip"></span><span class="ctl"><button data-d="-10">−</button><b class="val editable"></b><button data-d="10">+</button><span class="u" data-i18n="options.ms"></span><button class="rst" data-rst data-i18n-attr="title:common.resetTip">↺</button></span></div><div class="step" data-s="arr" data-min="${LIMITS.arr.min}" data-max="${LIMITS.arr.max}"><span class="lb" data-i18n="options.arr" data-i18n-attr="title:options.arrTip"></span><span class="ctl"><button data-d="-5">−</button><b class="val editable"></b><button data-d="5">+</button><span class="u" data-i18n="options.ms"></span><button class="rst" data-rst data-i18n-attr="title:common.resetTip">↺</button></span></div><div class="step" data-s="sdf"><span class="lb" data-i18n="options.sdf" data-i18n-attr="title:options.sdfTip"></span><span class="ctl"><button data-d="-1">−</button><b class="val"></b><button data-d="1">+</button><span class="u">×</span><button class="rst" data-rst data-i18n-attr="title:common.resetTip">↺</button></span></div><div class="dev-note" style="margin-top:10px" data-i18n="options.presetsSetDasArr"></div><div class="hp-list"></div><div class="tp-saverow"><input class="hp-name" type="text" maxlength="14" enterkeyhint="done" autocomplete="off" data-i18n-attr="placeholder:options.presetNamePlaceholder"><button class="hp-save" type="button" data-i18n="common.saveCurrent"></button></div><div class="grp-title"><span data-i18n="options.effects"></span><button class="grp-reset" data-grp="effects" type="button" data-i18n="options.reset" data-i18n-attr="title:options.resetTip"></button></div><div class="step" data-s="fx" data-min="${LIMITS.fx.min}" data-max="${LIMITS.fx.max}"><span class="lb" data-i18n="options.boardBounciness" data-i18n-attr="title:options.boardBouncinessTip"></span><span class="ctl"><button data-d="-10">−</button><b class="val editable"></b><button data-d="10">+</button><span class="u">%</span><button class="rst" data-rst data-i18n-attr="title:common.resetTip">↺</button></span></div><div class="step" data-s="clearFx" data-min="${LIMITS.clearFx.min}" data-max="${LIMITS.clearFx.max}"><span class="lb" data-i18n="options.clearParticles" data-i18n-attr="title:options.clearParticlesTip"></span><span class="ctl"><button data-d="-10">−</button><b class="val editable"></b><button data-d="10">+</button><span class="u">%</span><button class="rst" data-rst data-i18n-attr="title:common.resetTip">↺</button></span></div><div class="step" data-s="boardFlash" data-min="${LIMITS.boardFlash.min}" data-max="${LIMITS.boardFlash.max}"><span class="lb" data-i18n="options.boardFlash" data-i18n-attr="title:options.boardFlashTip"></span><span class="ctl"><button data-d="-10">−</button><b class="val editable"></b><button data-d="10">+</button><span class="u">%</span><button class="rst" data-rst data-i18n-attr="title:common.resetTip">↺</button></span></div><div class="step" data-s="bg"><span class="lb" data-i18n="options.backgroundEffect" data-i18n-attr="title:options.backgroundEffectTip"></span><span class="ctl"><button class="tgl" data-bg>ON</button></span></div><div class="grp-title"><span data-i18n="options.display"></span><button class="grp-reset" data-grp="display" type="button" data-i18n="options.reset" data-i18n-attr="title:options.resetTip"></button></div><div class="step" data-s="grid" data-min="0" data-max="100"><span class="lb" data-i18n="options.gridLines" data-i18n-attr="title:options.gridLinesTip"></span><span class="ctl"><button data-d="-10">−</button><b class="val editable"></b><button data-d="10">+</button><span class="u">%</span><button class="rst" data-rst data-i18n-attr="title:common.resetTip">↺</button></span></div><div class="theme-picker"><div class="theme-steps"><div class="step" data-s="blockshape"><span class="lb" data-i18n="options.blockShape" data-i18n-attr="title:options.blockShapeTip"></span><span class="ctl"><button class="tgl dd-trigger" aria-haspopup="listbox" data-blockshape>ROUNDED</button></span></div><div class="step" data-s="blockstyle"><span class="lb" data-i18n="options.blockStyle" data-i18n-attr="title:options.blockStyleTip"></span><span class="ctl"><button class="tgl dd-trigger" aria-haspopup="listbox" data-blockstyle>MATT</button></span></div><div class="step" data-s="colortheme"><span class="lb" data-i18n="options.colorTheme" data-i18n-attr="title:options.colorThemeTip"></span><span class="ctl"><button class="tgl dd-trigger" aria-haspopup="listbox" data-colortheme>CLASSIC</button></span></div></div><canvas class="theme-preview" width="1" height="1" aria-hidden="true"></canvas></div><div class="step" data-s="ghost"><span class="lb" data-i18n="options.ghostPiece" data-i18n-attr="title:options.ghostPieceTip"></span><span class="ctl"><button class="tgl dd-trigger" aria-haspopup="listbox" data-ghost>GRAY</button></span></div><div class="step" data-s="ghostOpacity" data-min="0" data-max="100"><span class="lb" data-i18n="options.ghostOpacity" data-i18n-attr="title:options.ghostOpacityTip"></span><span class="ctl"><button data-d="-10">−</button><b class="val editable"></b><button data-d="10">+</button><span class="u">%</span><button class="rst" data-rst data-i18n-attr="title:common.resetTip">↺</button></span></div><div class="grp-title"><span data-i18n="options.motion"></span><button class="grp-reset" data-grp="motion" type="button" data-i18n="options.reset" data-i18n-attr="title:options.resetTip"></button></div><div class="step" data-s="motion"><span class="lb" data-i18n="options.reduceMotion" data-i18n-attr="title:options.reduceMotionTip"></span><span class="ctl"><button class="tgl dd-trigger" aria-haspopup="listbox" data-motion>AUTO</button></span></div><div class="step" data-s="adaptive"><span class="lb" data-i18n="options.adaptiveQuality" data-i18n-attr="title:options.adaptiveQualityTip"></span><span class="ctl"><button class="tgl" data-adaptive>ON</button></span></div><div class="grp-title" data-netgrp style="display:none" data-i18n="options.onlineTitle"></div><div class="step" data-s="netbackend" data-netgrp style="display:none"><span class="lb" data-i18n="options.server" data-i18n-attr="title:options.serverTip"></span><span class="ctl"><button class="tgl dd-trigger" aria-haspopup="listbox" data-netbackend>AUTO</button></span></div><div class="grp-title" data-i18n="options.settingsFileTitle"></div><div class="krow" style="justify-content:flex-end;align-items:center;gap:8px;margin-top:6px"><div class="dev-note" style="flex:1;margin:0;text-align:start" data-i18n="options.exportYourSavedSettings"></div><button class="resetbind sf-export" type="button" data-i18n="options.export"></button><button class="resetbind sf-import" type="button" data-i18n="options.import"></button></div><div class="dev-note warn" data-editnote></div></div></div>`;

const TOUCH_LEGEND = `<div class="step" data-s="touchbtns"><span class="lb" data-i18n="controls.touchButtons" data-i18n-attr="title:controls.touchButtonsTip"></span><span class="ctl"><button class="tgl" data-touchbtns>ON</button></span></div><div class="step" data-s="swipeges"><span class="lb" data-i18n="controls.swipeGestures" data-i18n-attr="title:controls.swipeGesturesTip"></span><span class="ctl"><button class="tgl" data-swipeges>ON</button></span></div><div class="step" data-s="swipeSens"><span class="lb" data-i18n="controls.swipeSensitivity" data-i18n-attr="title:controls.swipeSensitivityTip"></span><span class="ctl"><button data-d="-1">−</button><b class="val"></b><button data-d="1">+</button><button class="rst" data-rst data-i18n-attr="title:common.resetTip">↺</button></span></div><div class="dev-note" data-i18n="controls.theseApplyToSingle"></div><div class="grp-title" style="margin-top:16px" data-i18n="controls.buttonLayoutTitle"></div><div class="dev-note" data-i18n="controls.tapAButtonBelow"></div><div class="touch-edit-grid"></div><div class="krow" style="margin-top:10px;justify-content:flex-end;"><button class="resetbind touch-layout-reset" type="button" data-i18n="controls.resetTouchLayout"></button></div><div class="grp-title" style="margin-top:16px" data-i18n="controls.layoutPresetsTitle"></div><div class="tp-saverow"><input class="tp-name" type="text" maxlength="14" enterkeyhint="done" autocomplete="off" data-i18n-attr="placeholder:controls.presetNamePlaceholder"><button class="tp-save" type="button" data-i18n="common.saveCurrent"></button></div><div class="touch-preset-list"></div><div class="grp-title" style="margin-top:16px" data-i18n="controls.gesturesTitle"></div><div class="dev-note" data-i18n="controls.tapTheValueTo"></div><div class="step" data-g="tap"><span class="lb" data-i18n="controls.tap" data-i18n-attr="title:controls.tapTip"></span><span class="ctl"><button class="tgl wide dd-trigger" aria-haspopup="listbox" data-gesture="tap">ROT CW</button></span></div><div class="step" data-g="swipeUp"><span class="lb" data-i18n="controls.swipeUp" data-i18n-attr="title:controls.swipeUpTip"></span><span class="ctl"><button class="tgl wide dd-trigger" aria-haspopup="listbox" data-gesture="swipeUp">ROT 180</button></span></div><div class="step" data-g="flickUp"><span class="lb" data-i18n="controls.flickUp" data-i18n-attr="title:controls.flickUpTip"></span><span class="ctl"><button class="tgl wide dd-trigger" aria-haspopup="listbox" data-gesture="flickUp">HOLD</button></span></div><div class="step" data-g="swipeDown"><span class="lb" data-i18n="controls.swipeDownHold" data-i18n-attr="title:controls.swipeDownHoldTip"></span><span class="ctl"><button class="tgl wide dd-trigger" aria-haspopup="listbox" data-gesture="swipeDown">SOFT</button></span></div><div class="step" data-g="flickDown"><span class="lb" data-i18n="controls.flickDown" data-i18n-attr="title:controls.flickDownTip"></span><span class="ctl"><button class="tgl wide dd-trigger" aria-haspopup="listbox" data-gesture="flickDown">HARD</button></span></div><div class="krow" style="margin-top:10px;justify-content:flex-end;"><button class="resetbind gesture-reset" type="button" data-i18n="controls.resetGestures"></button></div>`;

const CONTROLS_INNER = `<div class="sticky-bar"><button class="back-btn" data-back type="button" data-i18n="common.back"></button><span class="bar-title" data-i18n="controls.title"></span><span class="bar-right"><button class="resetbind" type="button" data-i18n="common.resetAll"></button></span></div><div class="screen-body"><div class="ctrl-tabs"><button class="ctrl-tab" data-ctrltab="key" type="button" data-i18n="controls.keyboard"></button><button class="ctrl-tab" data-ctrltab="mouse" type="button" data-i18n="controls.mouse"></button><button class="ctrl-tab" data-ctrltab="pad" type="button" data-i18n="controls.gamepad"></button><button class="ctrl-tab touch-only" data-ctrltab="touch" type="button" data-i18n="controls.touch"></button></div><div class="ctrl-page" data-dev="key"><div class="bindList" data-dev="key"></div></div><div class="ctrl-page" data-dev="mouse"><div class="step" data-s="mouse"><span class="lb" data-i18n="controls.mouseControl" data-i18n-attr="title:controls.mouseControlTip"></span><span class="ctl"><button class="tgl" data-mouse>OFF</button></span></div><div class="step" data-s="mousesteer"><span class="lb" data-i18n="controls.mouseSteering" data-i18n-attr="title:controls.mouseSteeringTip"></span><span class="ctl"><button class="tgl" data-mousesteer>ON</button></span></div><div class="bindList" data-dev="mouse"></div><div class="dev-note" data-mousenote></div></div><div class="ctrl-page" data-dev="pad"><div class="bindList" data-dev="pad"></div></div><div class="ctrl-page touch-only" data-dev="touch">${TOUCH_LEGEND}</div><div class="bind-note" data-bindnote></div></div>`;

const REPLAYS_INNER = `<div class="sticky-bar"><button class="back-btn" data-back type="button" data-i18n="common.back"></button><span class="bar-title" data-i18n="replays.title"></span><span class="bar-right"><button class="save-btn" id="loadReplayBtn" type="button" data-i18n="replays.loadFile"></button><input type="file" id="replayFileInput" accept=".json,.tzzreplay" style="display:none"></span></div><div class="screen-body"><div class="replay-list"></div></div>`;

const SCORES_INNER = `<div class="sticky-bar"><button class="back-btn" data-back type="button" data-i18n="common.back"></button><span class="bar-title" data-i18n="scores.title"></span><span class="bar-right"><button class="clearscores" type="button" data-i18n="scores.clear"></button></span></div><div class="screen-body"><div class="ctrl-tabs"><button class="ctrl-tab" data-scoretab="endless" type="button" data-i18n="common.endless"></button><button class="ctrl-tab" data-scoretab="sprint" type="button" data-i18n="common.sprint"></button><button class="ctrl-tab" data-scoretab="ultra" type="button" data-i18n="common.ultra"></button><button class="ctrl-tab" data-scoretab="wide" type="button" data-i18n="common.fourWide"></button></div><div class="scoreList"></div></div>`;

const MODES_INNER = `<div class="sticky-bar"><button class="back-btn" data-back type="button" data-i18n="common.back"></button><span class="bar-title" data-i18n="modes.title"></span><span class="bar-right"></span></div><div class="screen-body mode-body"><div class="mode-grid"><button class="mode-card mc-endless" data-mode="endless" type="button"><span class="mc-glyph">∞</span><span class="mc-name" data-i18n="common.endless"></span><span class="mc-desc" data-i18n="modes.endlessDesc"></span><span class="mc-best">BEST —</span></button><button class="mode-card mc-ultra" data-mode="ultra" type="button"><span class="mc-glyph">2:00</span><span class="mc-name" data-i18n="common.ultra"></span><span class="mc-desc" data-i18n="modes.ultraDesc"></span><span class="mc-best">BEST —</span></button><button class="mode-card mc-sprint" data-mode="sprint" type="button"><span class="mc-glyph">40</span><span class="mc-name" data-i18n="common.sprint"></span><span class="mc-desc" data-i18n="modes.sprintDesc"></span><span class="mc-best">BEST —</span></button><button class="mode-card mc-wide" data-mode="wide" type="button"><span class="mc-glyph">4W</span><span class="mc-name" data-i18n="common.fourWide"></span><span class="mc-desc" data-i18n="modes.fourWideDesc"></span><span class="mc-best">BEST —</span></button><button class="mode-card mc-practice" data-mode="practice" type="button"><span class="mc-glyph">PR</span><span class="mc-name" data-i18n="modes.practice"></span><span class="mc-desc" data-i18n="modes.practiceDesc"></span><span class="mc-best">CUSTOM</span></button></div></div>`;

const MULTIPLAYER_INNER = `<div class="sticky-bar"><button class="back-btn" data-back type="button" data-i18n="common.back"></button><span class="bar-title" data-i18n="multiplayer.title"></span><span class="bar-right"></span></div><div class="screen-body mode-body"><div class="mode-grid mp-grid"><button class="mode-card mc-local" data-mode="local" type="button"><span class="mc-glyph"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="7.5" r="3.2"/><path d="M3.5 19c.4-3.2 2.7-5.2 5.5-5.2s5.1 2 5.5 5.2"/><circle cx="16.8" cy="9" r="2.6"/><path d="M16 14.1c2.6-.3 4.6 1.5 5 4.4"/></svg></span><span class="mc-name" data-i18n="multiplayer.sameDevice"></span><span class="mc-desc" data-i18n="multiplayer.sameDeviceDesc"></span></button><button class="mode-card mc-lan" data-mode="lan" type="button"><span class="mc-glyph"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/></svg></span><span class="mc-name" data-i18n="multiplayer.lan"></span><span class="mc-desc" data-i18n="multiplayer.lanDesc"></span></button><button class="mode-card mc-online" data-mode="online" type="button"><span class="mc-glyph"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.8 2.6 4.2 5.6 4.2 9S14.8 18.4 12 21c-2.8-2.6-4.2-5.6-4.2-9S9.2 5.6 12 3z"/></svg></span><span class="mc-name" data-i18n="multiplayer.online"></span><span class="mc-desc" data-i18n="multiplayer.onlineDesc"></span></button></div></div>`;

/** The markup of the cards that choose the kind of versus match. */
export const VSM_GRID_HTML = `<div class="vsm-grid"><button class="vsm-card" data-vsm="battle" type="button"><span class="vsm-name" data-i18n="vsMode.battleNormal"></span><span class="vsm-desc" data-i18n="vsMode.battleNormalDesc"></span></button><button class="vsm-card" data-vsm="wide" type="button"><span class="vsm-name" data-i18n="vsMode.battle4Wide"></span><span class="vsm-desc" data-i18n="vsMode.battle4WideDesc"></span></button><button class="vsm-card" data-vsm="endless" type="button"><span class="vsm-name" data-i18n="vsMode.endless"></span><span class="vsm-desc" data-i18n="vsMode.endlessDesc"></span></button><button class="vsm-card" data-vsm="ultra" type="button"><span class="vsm-name" data-i18n="vsMode.ultra"></span><span class="vsm-desc" data-i18n="vsMode.ultraDesc"></span></button><button class="vsm-card" data-vsm="sprint" type="button"><span class="vsm-name" data-i18n="vsMode.sprint"></span><span class="vsm-desc" data-i18n="vsMode.sprintDesc"></span></button></div>`;

/** The markup of the match rules steppers. */
export const MP_RULES_HTML = `<div class="grp-title" data-i18n="rules.rulesTitle"></div><div class="step" data-v="rounds" data-min="${LIMITS.rounds.min}" data-max="${LIMITS.rounds.max}"><span class="lb" data-i18n="rules.roundsToWin" data-i18n-attr="title:rules.roundsToWinTip"></span><span class="ctl"><button data-d="-1">−</button><b class="val editable"></b><button data-d="1">+</button><span class="u"></span><button class="rst" data-rst data-i18n-attr="title:common.resetTip">↺</button></span></div><div class="step" data-v="target"><span class="lb" data-i18n="rules.targetStrategy" data-i18n-attr="title:rules.targetStrategyTip"></span><span class="ctl"><button class="tgl wide dd-trigger" aria-haspopup="listbox" data-vtgl="target">RANDOM</button></span></div><div class="mp-rules"><div class="mp-rules-in"><div class="step" data-v="grav" data-min="${LIMITS.grav.min}" data-max="${LIMITS.grav.max}" data-digits="${DIGITS.grav}" data-float><span class="lb" data-i18n="rules.gravity" data-i18n-attr="title:rules.gravityTip"></span><span class="ctl"><button data-d="-0.005">−</button><b class="val editable"></b><button data-d="0.005">+</button><span class="u">G</span><button class="rst" data-rst data-i18n-attr="title:common.resetTip">↺</button></span></div><div class="step" data-v="gravInc" data-min="${LIMITS.gravInc.min}" data-max="${LIMITS.gravInc.max}" data-digits="${DIGITS.gravInc}" data-float><span class="lb" data-i18n="rules.gravityIncrease" data-i18n-attr="title:rules.gravityIncreaseTip"></span><span class="ctl"><button data-d="-0.0005">−</button><b class="val editable"></b><button data-d="0.0005">+</button><span class="u">G/S</span><button class="rst" data-rst data-i18n-attr="title:common.resetTip">↺</button></span></div><div class="step" data-v="gravMargin" data-min="${LIMITS.gravMarginSec.min}" data-max="${LIMITS.gravMarginSec.max}" data-digits="${DIGITS.gravMargin}" data-unit="s"><span class="lb" data-i18n="rules.gravityMargin" data-i18n-attr="title:rules.gravityMarginTip"></span><span class="ctl"><button data-d="-5">−</button><b class="val editable"></b><button data-d="5">+</button><span class="u" data-i18n="rules.sec"></span><button class="rst" data-rst data-i18n-attr="title:common.resetTip">↺</button></span></div><div class="step" data-v="gMult" data-min="${LIMITS.gMult.min}" data-max="${LIMITS.gMult.max}" data-digits="${DIGITS.gMult}" data-float><span class="lb" data-i18n="rules.garbageMult" data-i18n-attr="title:rules.garbageMultTip"></span><span class="ctl"><button data-d="-0.25">−</button><b class="val editable"></b><button data-d="0.25">+</button><span class="u">×</span><button class="rst" data-rst data-i18n-attr="title:common.resetTip">↺</button></span></div><div class="step" data-v="gMargin" data-min="${LIMITS.gMarginSec.min}" data-max="${LIMITS.gMarginSec.max}" data-digits="${DIGITS.gMargin}" data-unit="s"><span class="lb" data-i18n="rules.garbageMargin" data-i18n-attr="title:rules.garbageMarginTip"></span><span class="ctl"><button data-d="-1">−</button><b class="val editable"></b><button data-d="1">+</button><span class="u" data-i18n="rules.sec"></span><button class="rst" data-rst data-i18n-attr="title:common.resetTip">↺</button></span></div><div class="step" data-v="gInc" data-min="${LIMITS.gInc.min}" data-max="${LIMITS.gInc.max}" data-digits="${DIGITS.gInc}" data-float><span class="lb" data-i18n="rules.garbageIncrease" data-i18n-attr="title:rules.garbageIncreaseTip"></span><span class="ctl"><button data-d="-0.001">−</button><b class="val editable"></b><button data-d="0.001">+</button><span class="u">/S</span><button class="rst" data-rst data-i18n-attr="title:common.resetTip">↺</button></span></div></div></div>`;

const PRACTICE_INNER = `<div class="sticky-bar"><button class="back-btn" data-back type="button" data-i18n="common.back"></button><span class="bar-title" data-i18n="practice.title"></span><span class="bar-right"><button class="resetbind practicereset" type="button" data-i18n="common.resetAll"></button></span></div><div class="screen-body"><div class="settings"><div class="start-wrap"><button class="menu-btn primary" data-nav="play" type="button" data-i18n="practice.start"></button></div><div class="start-wrap"><button class="menu-btn" id="capOpenBtn" type="button" data-i18n="practice.boardLibrary"></button></div><div class="grp-title" data-i18n="practice.gravityTitle"></div><div class="step" data-t="level" data-min="${LIMITS.level.min}" data-max="${LIMITS.level.max}"><span class="lb" data-i18n="practice.startLevel" data-i18n-attr="title:practice.startLevelTip"></span><span class="ctl"><button data-d="-1">−</button><b class="val editable"></b><button data-d="1">+</button><button class="rst" data-rst data-i18n-attr="title:common.resetTip">↺</button></span></div><div class="step" data-t="levelUp"><span class="lb" data-i18n="practice.levelUp" data-i18n-attr="title:practice.levelUpTip"></span><span class="ctl"><button class="tgl" data-tgl="levelUp">OFF</button></span></div><div class="grp-title" data-i18n="practice.boardSizeTitle"></div><div class="step" data-t="width" data-min="4" data-max="20"><span class="lb" data-i18n="practice.width" data-i18n-attr="title:practice.widthTip"></span><span class="ctl"><button data-d="-1">−</button><b class="val editable"></b><button data-d="1">+</button><span class="u" data-i18n="practice.cols"></span><button class="rst" data-rst data-i18n-attr="title:common.resetTip">↺</button></span></div><div class="step" data-t="height" data-min="4" data-max="40"><span class="lb" data-i18n="practice.height" data-i18n-attr="title:practice.heightTip"></span><span class="ctl"><button data-d="-1">−</button><b class="val editable"></b><button data-d="1">+</button><span class="u" data-i18n="practice.rows"></span><button class="rst" data-rst data-i18n-attr="title:common.resetTip">↺</button></span></div><div class="grp-title" data-i18n="practice.garbageTitle"></div><div class="step" data-t="garbage" data-min="0" data-max="40"><span class="lb" data-i18n="practice.garbageLines" data-i18n-attr="title:practice.garbageLinesTip"></span><span class="ctl"><button data-d="-1">−</button><b class="val editable"></b><button data-d="1">+</button><span class="u" data-i18n="practice.lines"></span><button class="rst" data-rst data-i18n-attr="title:common.resetTip">↺</button></span></div><div class="step" data-t="mess" data-min="0" data-max="100"><span class="lb" data-i18n="practice.messiness" data-i18n-attr="title:practice.messinessTip"></span><span class="ctl"><button data-d="-5">−</button><b class="val editable"></b><button data-d="5">+</button><span class="u">%</span><button class="rst" data-rst data-i18n-attr="title:common.resetTip">↺</button></span></div><div class="grp-title" data-i18n="practice.autoGarbageTitle"></div><div class="step" data-t="autoGarbage"><span class="lb" data-i18n="practice.autoGarbage" data-i18n-attr="title:practice.autoGarbageTip"></span><span class="ctl"><button class="tgl" data-tgl="autoGarbage">OFF</button></span></div><div class="step" data-t="autoIntervalMin" data-min="${LIMITS.autoInterval.min}" data-max="${LIMITS.autoInterval.max}"><span class="lb" data-i18n="practice.minInterval" data-i18n-attr="title:practice.minIntervalTip"></span><span class="ctl"><button data-d="-1">−</button><b class="val editable"></b><button data-d="1">+</button><span class="u" data-i18n="practice.sec"></span><button class="rst" data-rst data-i18n-attr="title:common.resetTip">↺</button></span></div><div class="step" data-t="autoIntervalMax" data-min="${LIMITS.autoInterval.min}" data-max="${LIMITS.autoInterval.max}"><span class="lb" data-i18n="practice.maxInterval" data-i18n-attr="title:practice.maxIntervalTip"></span><span class="ctl"><button data-d="-1">−</button><b class="val editable"></b><button data-d="1">+</button><span class="u" data-i18n="practice.sec"></span><button class="rst" data-rst data-i18n-attr="title:common.resetTip">↺</button></span></div><div class="step" data-t="autoMin" data-min="${LIMITS.autoLines.min}" data-max="${LIMITS.autoLines.max}"><span class="lb" data-i18n="practice.minLines" data-i18n-attr="title:practice.minLinesTip"></span><span class="ctl"><button data-d="-1">−</button><b class="val editable"></b><button data-d="1">+</button><span class="u" data-i18n="practice.lines"></span><button class="rst" data-rst data-i18n-attr="title:common.resetTip">↺</button></span></div><div class="step" data-t="autoMax" data-min="${LIMITS.autoLines.min}" data-max="${LIMITS.autoLines.max}"><span class="lb" data-i18n="practice.maxLines" data-i18n-attr="title:practice.maxLinesTip"></span><span class="ctl"><button data-d="-1">−</button><b class="val editable"></b><button data-d="1">+</button><span class="u" data-i18n="practice.lines"></span><button class="rst" data-rst data-i18n-attr="title:common.resetTip">↺</button></span></div><div class="grp-title" data-i18n="practice.rulesTitle"></div><div class="step" data-t="disableHold"><span class="lb" data-i18n="practice.disableHold" data-i18n-attr="title:practice.disableHoldTip"></span><span class="ctl"><button class="tgl" data-tgl="disableHold">OFF</button></span></div><div class="step" data-t="infiniteHold"><span class="lb" data-i18n="practice.infiniteHold" data-i18n-attr="title:practice.infiniteHoldTip"></span><span class="ctl"><button class="tgl" data-tgl="infiniteHold">OFF</button></span></div><div class="step" data-t="disableLock"><span class="lb" data-i18n="practice.unlimitedLockResets" data-i18n-attr="title:practice.unlimitedLockResetsTip"></span><span class="ctl"><button class="tgl" data-tgl="disableLock">OFF</button></span></div><div class="dev-note warn" data-editnote></div></div></div>`;

const VS_INNER = `<div class="sticky-bar"><button class="back-btn" data-back type="button" data-i18n="common.back"></button><span class="bar-title" data-i18n="versus.title"></span><span class="bar-right"><button class="resetbind vsreset" type="button" data-i18n="common.resetAll"></button></span></div><div class="screen-body"><div class="settings"><div class="start-wrap"><button class="menu-btn primary" data-vnav="start" type="button" data-i18n="versus.startMatch"></button></div><div class="grp-title" data-i18n="versus.playersTitle"></div><div class="mp-lobby"></div><div class="grp-title" data-i18n="versus.gameModeTitle"></div>${VSM_GRID_HTML}<div class="grp-title mob-only" data-i18n="versus.layoutTitle"></div><div class="step mob-only" data-v="reverse"><span class="lb" data-i18n="versus.faceToFaceReverse" data-i18n-attr="title:versus.faceToFaceReverseTip"></span><span class="ctl"><button class="tgl" data-vtgl="reverse">OFF</button></span></div><div id="botSettingsBlock" style="display:none"><div class="grp-title" data-i18n="versus.botSettingsTitle"></div><div id="botSettingsSteps"></div></div>${MP_RULES_HTML}<div class="dev-note warn" data-editnote></div></div></div>`;

/** Shows the `title` text of `el` in a bubble for a moment, since a touch screen cannot hover. */
export function showTip(el) {
  const txt = el.getAttribute("title") || "";
  if (!txt) return;
  const tip = $("tip");
  tip.textContent = txt;
  const r = el.getBoundingClientRect();
  const above = r.top > 96;
  tip.style.left = clamp(r.left + r.width / 2, 150, innerWidth - 150) + "px";
  tip.style.top = (above ? r.top - 8 : r.bottom + 8) + "px";
  tip.style.transform = above ? "translate(-50%,-100%)" : "translate(-50%,0)";
  tip.classList.add("on");
  clearTimeout(screensState.tipT);
  screensState.tipT = setTimeout(() => tip.classList.remove("on"), 2600);
}

/** Hides that bubble. */
export function hideTip() {
  const tip = $("tip");
  if (tip) tip.classList.remove("on");
}

function blur(t) {
  try {
    t.blur();
  } catch (_) {
    log.debug("ui/screens.blur", _);
  }
}

/**
 * Builds the menu screens that share markup and attaches the page's event listeners. Run once at
 * start.
 */
export function wireUI() {
  document.querySelectorAll('[data-screen="options"]').forEach((el) => {
    el.innerHTML = OPTIONS_INNER;
    applyStatic(el);
  });
  mountLanguagePicker();
  document.querySelectorAll('[data-screen="controls"]').forEach((el) => {
    el.innerHTML = CONTROLS_INNER;
    applyStatic(el);
  });
  document.querySelectorAll('[data-screen="scores"]').forEach((el) => {
    el.innerHTML = SCORES_INNER;
    applyStatic(el);
  });
  document.querySelectorAll('[data-screen="replays"]').forEach((el) => {
    el.innerHTML = REPLAYS_INNER;
    applyStatic(el);
  });
  document.querySelectorAll('[data-screen="singleplayer"]').forEach((el) => {
    el.innerHTML = MODES_INNER;
    applyStatic(el);
  });
  document.querySelectorAll('[data-screen="multiplayer"]').forEach((el) => {
    el.innerHTML = MULTIPLAYER_INNER;
    applyStatic(el);
  });
  document.querySelectorAll('[data-screen="online-lobby"]').forEach((el) => {
    el.innerHTML = screensState.ONLINE_LOBBY_INNER;
    applyStatic(el);
  });
  document.querySelectorAll('[data-screen="practice"]').forEach((el) => {
    el.innerHTML = PRACTICE_INNER;
    applyStatic(el);
  });
  document.querySelectorAll('[data-screen="vsbot"]').forEach((el) => {
    el.innerHTML = VS_INNER;
    applyStatic(el);
  });
  document.querySelectorAll(".vol-slider").forEach((s) => {
    s.addEventListener("input", onVolInput);
    s.addEventListener("change", onVolChange);
  });
  document.addEventListener(
    "pointerdown",
    (e) => {
      const btn = e.target.closest && e.target.closest(".step button[data-d]");
      if (!btn || btn.disabled) return;
      closeActiveValueEditor();
      stepPressReset();
      stepPress.btn = btn;
      stepPress.pid = e.pointerId;
      stepPress.sx = e.clientX;
      stepPress.sy = e.clientY;
      if (e.pointerType === "mouse") stepPressActivate(btn);
      else
        stepPress.confirmT = setTimeout(() => {
          stepPress.confirmT = null;
          if (stepPress.btn === btn && !stepPress.cancelled) stepPressActivate(btn);
        }, STEP_CONFIRM_MS);
    },
    true,
  );
  document.addEventListener(
    "pointermove",
    (e) => {
      if (!stepPress.btn || e.pointerId !== stepPress.pid || stepPress.activated) return;
      const dx = e.clientX - stepPress.sx,
        dy = e.clientY - stepPress.sy;
      if (dx * dx + dy * dy > STEP_MOVE_TOL * STEP_MOVE_TOL) {
        stepPress.cancelled = true;
        if (stepPress.confirmT) {
          clearTimeout(stepPress.confirmT);
          stepPress.confirmT = null;
        }
        stepPress.btn = null;
        stepPress.pid = null;
      }
    },
    true,
  );
  document.addEventListener(
    "pointerup",
    (e) => {
      if (!stepPress.btn || e.pointerId !== stepPress.pid) return;
      if (stepPress.confirmT) {
        clearTimeout(stepPress.confirmT);
        stepPress.confirmT = null;
        if (!stepPress.cancelled) {
          stepPress.btn.dataset.ph = "1";
          activateStepButton(stepPress.btn);
        }
      }
      stopStepHold();
      stepPressReset();
    },
    true,
  );
  document.addEventListener(
    "pointercancel",
    (e) => {
      if (stepPress.pid !== null && e.pointerId !== stepPress.pid) return;
      if (stepPress.confirmT) {
        clearTimeout(stepPress.confirmT);
        stepPress.confirmT = null;
      }
      stopStepHold();
      stepPressReset();
    },
    true,
  );
  ["pointerup", "pointercancel", "pointerleave"].forEach((ev) => {
    document.addEventListener(ev, () => stopStepHold(), true);
  });
  document.addEventListener("keydown", (e) => {
    const tg = e.target;
    if (
      tg &&
      tg.classList &&
      (tg.classList.contains("tp-name") || tg.classList.contains("hp-name")) &&
      e.key === "Enter"
    ) {
      e.preventDefault();
      const row = tg.closest(".tp-saverow");
      const b = row && row.querySelector(".tp-save, .hp-save");
      if (b) b.click();
    }
  });
  document.addEventListener("click", (e) => {
    const _ai = document.querySelector(".val input");
    if (_ai && _ai !== e.target) {
      const _av = _ai.closest(".val.editable");
      const _cv = e.target.closest && e.target.closest(".val.editable");
      if (_cv !== _av) closeActiveValueEditor();
    }
    const val = e.target.closest && e.target.closest(".val.editable");
    if (val && e.target.tagName !== "INPUT") {
      const step = val.closest(".step");
      if (
        step &&
        step.dataset.min !== undefined &&
        !step.classList.contains("disabled") &&
        !step.style.opacity
      ) {
        openValueEditor(val, step);
        return;
      }
    }
    const t = e.target.closest && e.target.closest("button");
    if (!t) {
      if (
        menuOpen() &&
        bindingsState.openOverlayEl &&
        bindingsState.openOverlayEl.contains(e.target)
      ) {
        gameState.kbNavActive = false;
        setKbFocus(null);
      }
      return;
    }
    if (t.id === "onlineLeaveBtn") return;
    if (t.closest("#touch") || t.closest("#touch2")) {
      blur(t);
      return;
    }
    if (menuOpen() && t.closest(".menu-full") && e.detail > 0) {
      gameState.kbNavActive = false;
      setKbFocus(t);
    }
    if (t.classList.contains("piece-cancel")) {
      closePieceModal();
      return blur(t);
    }
    if (t.id === "loadReplayBtn") {
      $("replayFileInput").click();
      return blur(t);
    }
    if (t.classList.contains("save-btn")) {
      saveAll();
      settingsState.optsSnapshot = snapOpts();
      showEditNote(settingsSavedNote());
      return blur(t);
    }
    if (t.classList.contains("touch-edit-btn")) {
      handleTouchEditClick(+t.dataset.idx);
      return blur(t);
    }
    if (t.classList.contains("touch-layout-reset")) {
      resetTouchLayout();
      return blur(t);
    }
    if (t.classList.contains("gesture-reset")) {
      game.gestures = {
        tap: "rotateCW",
        swipeUp: "rotate180",
        swipeDown: "soft",
        flickDown: "hard",
        flickUp: "hold",
      };
      syncToggles();
      saveOpts();
      return blur(t);
    }
    if (handleSettingsIoClick(t)) return blur(t);
    if (t.classList.contains("tp-apply")) {
      applyTouchPreset(t.dataset.name);
      return blur(t);
    }
    if (t.classList.contains("tp-del")) {
      const nm = t.dataset.name;
      askConfirm(touchPresetDeleteQuestion(nm), confirmDeleteLabel(), () => deleteTouchPreset(nm));
      return blur(t);
    }
    if (t.classList.contains("tp-save")) {
      saveTouchPreset(t);
      return blur(t);
    }
    if (t.classList.contains("cancellisten")) {
      cancelListen();
      return blur(t);
    }
    const mtb = t.closest(".mp-type-btn");
    if (mtb) {
      mpSetType(+mtb.dataset.slot, mtb.dataset.type);
      return blur(mtb);
    }
    const mtgl = t.closest("[data-toggle]");
    if (mtgl) {
      const slot = +mtgl.dataset.slot;
      const p = versusLobbyState.vs.players[slot];
      if (p && p.type === "user") {
        const k = mtgl.dataset.toggle;
        if (k === "touch" || k === "swipe") {
          const other = k === "touch" ? "swipe" : "touch";
          if (p[k] && !p[other]) {
            showEditNote(keepTouchOrSwipeNote());
          } else {
            p[k] = !p[k];
            saveVs();
            refreshVs();
          }
        }
      }
      return blur(mtgl);
    }
    const mdb = t.closest(".mp-dev-btn");
    if (mdb) {
      mpAssignDev(+mdb.dataset.slot, mdb.dataset.dev);
      return blur(mdb);
    }
    const menuBtn = t.closest(".dd-trigger");
    if (menuBtn) {
      const spec = dropdownSpecOf(menuBtn) ?? choiceMenuFor(menuBtn);
      if (spec) toggleDropdown(menuBtn, spec, e.detail === 0);
      return;
    }
    const vtgl = t.closest("[data-vtgl]");
    if (vtgl) {
      const k = vtgl.dataset.vtgl;
      versusLobbyState.vs[k] = !versusLobbyState.vs[k];
      clampVs();
      saveVs();
      refreshVs();
      if (versusLobbyState.vsActive !== undefined && versusLobbyState.vsActive) mpComputeU();
      return blur(vtgl);
    }
    const tgb = t.closest("[data-touchbtns]");
    if (tgb) {
      if (bindingsState.touchBtnsOn && !bindingsState.swipeOn) {
        showNote(keepOneInputNote());
      } else {
        bindingsState.touchBtnsOn = !bindingsState.touchBtnsOn;
        saveOpts();
        syncToggles();
        syncPad();
      }
      return blur(tgb);
    }
    const swb = t.closest("[data-swipeges]");
    if (swb) {
      if (bindingsState.swipeOn && !bindingsState.touchBtnsOn) {
        showNote(keepOneInputNote());
      } else {
        bindingsState.swipeOn = !bindingsState.swipeOn;
        saveOpts();
        syncToggles();
        syncPad();
      }
      return blur(swb);
    }
    const stepD = t.closest(".step button[data-d]");
    if (stepD) {
      if (stepD.dataset.ph) {
        delete stepD.dataset.ph;
        return blur(stepD);
      }
      if (stepD.closest(".step.disabled")) return blur(stepD);
      activateStepButton(stepD);
      return blur(stepD);
    }
    if (t.classList.contains("cf-btn")) {
      if (t.dataset.cf === "ok") {
        if (bindingsState.pending) confirmPending();
        else if (bindingsState.confirmCb) {
          const cb = bindingsState.confirmCb;
          closeCf();
          cb();
        }
      } else if (t.dataset.cf === "stay") closeCf();
      else {
        if (bindingsState.pending) cancelPending();
        else {
          const cb = bindingsState.cancelCb;
          closeCf();
          if (cb) cb();
        }
      }
      return blur(t);
    }
    if (t.classList.contains("addbind")) {
      const page = t.closest(".ctrl-page");
      startListen(t.dataset.act, page ? page.dataset.dev : "key");
      return blur(t);
    }
    if (t.classList.contains("rm")) {
      removeBinding(t.dataset.act, t.dataset.k);
      return blur(t);
    }
    if (t.classList.contains("rstrow")) {
      cancelListen();
      resetAction(t.dataset.act);
      return blur(t);
    }
    if (t.classList.contains("clearscores")) {
      askConfirm(clearScoresQuestion(), confirmDeleteAllLabel(), clearScores);
      return blur(t);
    }
    if (t.id === "saveReplayBtn") {
      if (replayState.replayData) {
        saveReplayAsking(replayState.replayData, {
          onDone: () => {
            const _rl = t.querySelector(".mm-label");
            const savedLabel = replaySaveReplayLabel(true);
            if (_rl) _rl.textContent = savedLabel;
            else t.textContent = savedLabel;
            t.style.filter = "grayscale(0.6) brightness(0.8)";
            t.style.pointerEvents = "none";
          },
        });
      }
      return blur(t);
    }
    if (t.dataset.replayId) {
      const id = t.dataset.replayId;
      (async () => {
        let replays = [];
        try {
          replays = JSON.parse(storage.get("tetris_replays") || "[]");
        } catch (_) {
          log.debug("ui/screens.wireUI", _);
        }
        const r = replays.find((x) => x.id === id);
        if (r) {
          const d = await rpEntryData(r);
          if (d) startReplay(d);
        }
      })();
      return blur(t);
    }
    if (t.dataset.replayDel) {
      const id = t.dataset.replayDel;
      askConfirm(replayDeleteConfirmHtml(), replayDeleteOkLabel(), () => {
        let replays = [];
        try {
          replays = JSON.parse(storage.get("tetris_replays") || "[]");
        } catch (_) {
          log.debug("ui/screens.wireUI#2", _);
        }
        replays = replays.filter((x) => x.id !== id);
        storage.set("tetris_replays", JSON.stringify(replays));
        renderReplaysList();
      });
      return blur(t);
    }
    if (t.dataset.replayEdit) {
      const id = t.dataset.replayEdit;
      let replays = [];
      try {
        replays = JSON.parse(storage.get("tetris_replays") || "[]");
      } catch (_) {
        log.debug("ui/screens.wireUI#3", _);
      }
      const r = replays.find((x) => x.id === id);
      if (r) {
        const cur = r.name && r.name.trim() ? r.name : replayTitleText(r.meta);
        askConfirm(
          replayRenamePromptHtml() +
            '<br><input id="replayNameInput" aria-label="' +
            replayNameLabelAttr() +
            '" type="text" maxlength="40" class="tp-name" style="margin-top:10px;width:100%" value="' +
            escapeHtml(cur) +
            '">',
          replaySaveOkLabel(),
          () => {
            const inp = $("replayNameInput");
            const nm = inp ? inp.value.trim() : "";
            r.name = nm || replayTitleText(r.meta);
            try {
              storage.set("tetris_replays", JSON.stringify(replays));
            } catch (_) {
              log.debug("ui/screens.wireUI#4", _);
            }
            renderReplaysList();
          },
        );
      }
      return blur(t);
    }
    if (t.id === "replayPlayPause") {
      replayTogglePlay();
      return blur(t);
    }
    if (t.dataset.replayDl) {
      const id = t.dataset.replayDl;
      (async () => {
        let replays = [];
        try {
          replays = JSON.parse(storage.get("tetris_replays") || "[]");
        } catch (_) {
          log.debug("ui/screens.wireUI#5", _);
        }
        const r = replays.find((x) => x.id === id);
        if (r) {
          const d = await rpEntryData(r);
          if (d) downloadReplayFile(d);
        }
      })();
      return blur(t);
    }
    if (t.id === "replayExit" || t.id === "replayExitBtn") {
      exitReplay();
      return blur(t);
    }
    if (t.classList.contains("replay-speed")) {
      replayState.replaySpeed = parseFloat(t.dataset.speed);
      document
        .querySelectorAll(".replay-speed")
        .forEach((b) => b.classList.toggle("active", b === t));
      return blur(t);
    }
    if (t.classList.contains("replay-round-btn")) {
      replayState.replayCurrentRound = parseInt(t.dataset.round);
      replayState.replayTime = 0;
      updateReplayUI();
      return blur(t);
    }
    if (t.classList.contains("practicereset")) {
      askConfirm(practiceResetQuestion(), confirmResetLabel(), () => {
        const keep = Array.isArray(configState.practice.boards) ? configState.practice.boards : [];
        configState.practice = { ...PRACTICE_DEFAULTS };
        configState.practice.boards = keep;
        configState.practice.boardSel = -1;
        configState.practice.startExtras = null;
        clampPractice();
        savePractice();
        refreshPractice();
        try {
          renderBoardList();
        } catch (_) {
          log.debug("ui/screens.wireUI#6", _);
        }
      });
      return blur(t);
    }
    if (t.classList.contains("vsreset")) {
      askConfirm(versusResetQuestion(), confirmResetLabel(), () => {
        versusLobbyState.vs = JSON.parse(JSON.stringify(VS_DEFAULTS));
        clampVs();
        saveVs();
        refreshVs();
      });
      return blur(t);
    }
    const vsmc = t.closest(".vsm-card");
    if (vsmc) {
      versusLobbyState.vs.submode = vsmc.dataset.vsm;
      clampVs();
      saveVs();
      refreshVs();
      return blur(vsmc);
    }
    if (t.dataset.vnav === "start") {
      vsStartMatch();
      return blur(t);
    }
    if (t.classList.contains("resetbind")) {
      const dev = bindingsState.ctrlDev;
      if (dev === "touch") {
        askConfirm(touchResetQuestion(), confirmResetLabel(), () => {
          touchState.touchOrder = TOUCH_DEFAULT_ORDER.slice();
          touchState.touchSel = null;
          saveTouchOrder();
          renderTouchBars();
          renderTouchEditor();
          renderTouchPresets();
          game.gestures = {
            tap: "rotateCW",
            swipeUp: "rotate180",
            swipeDown: "soft",
            flickDown: "hard",
            flickUp: "hold",
          };
          syncToggles();
          saveOpts();
        });
      } else {
        askConfirm(bindingsResetQuestion(dev), confirmResetLabel(), () => resetBindingsForDev(dev));
      }
      return blur(t);
    }
    if (t.classList.contains("back-btn")) {
      if (t.id === "capBackBtn") {
        if (captureState.capMode !== undefined && captureState.capMode === "live") {
          capStopStream();
          capShowSources();
          capNote("");
        } else capClose();
        return blur(t);
      }
      if (t.id === "bvBackBtn") {
        bvClose();
        return blur(t);
      }
      if (
        onlineSessionState.isLanMode !== undefined &&
        onlineSessionState.isLanMode &&
        document.getElementById("lanSetupScreen") &&
        document.getElementById("lanSetupScreen").style.display !== "none"
      ) {
        if (lanState.lanFromLobby !== undefined && lanState.lanFromLobby) {
          lanReturnToLobby();
          return blur(t);
        }
        const _lanAct = document.getElementById("lanActive");
        if (_lanAct && _lanAct.style.display !== "none") {
          lanBackToMain();
          return blur(t);
        }
        leaveLanMode();
        goBack(t.closest(".overlay"));
        return blur(t);
      }
      goBack(t.closest(".overlay"));
      return blur(t);
    }
    if (t.classList.contains("ctrl-tab")) {
      if (t.dataset.ctrltab) showCtrlPage(t.dataset.ctrltab);
      else if (t.dataset.scoretab) renderScoreList(t.dataset.scoretab);
      return blur(t);
    }
    if (t.classList.contains("mode-card")) {
      const m = t.dataset.mode;
      if (m === "local") {
        selectMode("vsbot");
        showScreen(t.closest(".overlay"), "vsbot");
        return blur(t);
      }
      if (m === "online") {
        leaveLanMode();
        onlineSessionState.isLanMode = false;
        onlineSessionState.netMode = "supabase";
        initSupabase();
        showScreen(t.closest(".overlay"), "online-lobby");
        return blur(t);
      }
      if (m === "lan") {
        showLanSetupScreen();
        showScreen(t.closest(".overlay"), "online-lobby");
        return blur(t);
      }
      selectMode(m);
      if (m === "practice") showScreen(t.closest(".overlay"), "practice");
      else if (m === "vsbot") showScreen(t.closest(".overlay"), "vsbot");
      else startCountdown();
      return blur(t);
    }
    const botStep = t.closest("[data-bot-step]");
    if (botStep) {
      const slot = +botStep.dataset.slot;
      const key = botStep.dataset.key;
      const p = versusLobbyState.vs.players[slot];
      if (p && p.type === "bot") {
        if (t.dataset.rst !== undefined) {
          p[key] = key === "autoPps" ? VS_DEFAULTS.autoPps : VS_DEFAULTS[key];
        } else if (t.classList.contains("tgl")) {
          p[key] = !p[key];
        }
        saveVs();
        refreshVs();
      }
      return blur(t);
    }
    const vStep = t.closest(".step[data-v]");
    if (vStep) {
      if (t.closest("[data-vtgt]")) {
      } else {
        if (t.dataset.rst !== undefined) {
          const k = vStep.dataset.v;
          versusLobbyState.vs[k] = VS_DEFAULTS[k];
          clampVs();
          saveVs();
          refreshVs();
        }
        return blur(t);
      }
    }
    const prStep = t.closest(".step[data-t]");
    if (prStep) {
      if (t.classList.contains("tgl")) {
        const key = t.dataset.tgl || prStep.dataset.t;
        configState.practice[key] = !configState.practice[key];
        if (key === "disableHold" && configState.practice.disableHold)
          configState.practice.infiniteHold = false;
        if (key === "infiniteHold" && configState.practice.infiniteHold)
          configState.practice.disableHold = false;
        clampPractice();
        savePractice();
        refreshPractice();
        return blur(t);
      }
      if (t.dataset.rst !== undefined) {
        const k = prStep.dataset.t;
        configState.practice[k] = PRACTICE_DEFAULTS[k];
        clampPractice();
        savePractice();
        refreshPractice();
        return blur(t);
      }
      return blur(t);
    }
    if (t.dataset.nav) {
      const v = t.dataset.nav;
      const ov = t.closest(".overlay");
      if (v === "options") showScreen(ov, "options");
      else if (v === "controls") showScreen(ov, "controls");
      else if (v === "scores") showScreen(ov, "scores");
      else if (v === "replays") showScreen(ov, "replays");
      else if (v === "singleplayer") showScreen(ov, "singleplayer");
      else if (v === "multiplayer") showScreen(ov, "multiplayer");
      else if (v === "practice") showScreen(ov, "practice");
      else if (v === "vsbot") {
        if (
          (onlineSessionState.isOnlineGame !== undefined && onlineSessionState.isOnlineGame) ||
          onlineSessionState.onlineRoomId ||
          onlineSessionState.isSpectator
        ) {
          backToOnlineLobby();
        } else showScreen(ov, "vsbot");
      } else if (v === "menu") {
        if (
          (onlineSessionState.isOnlineGame !== undefined && onlineSessionState.isOnlineGame) ||
          onlineSessionState.onlineRoomId ||
          onlineSessionState.isSpectator
        ) {
          if (onlineSessionState.isOnlineGame) {
            askConfirm(leaveToMenuQuestion(), confirmLeaveLabel(), () => leaveOnlineRoom(true));
          } else {
            backToOnlineLobby();
          }
        } else if (game.state === "paused" && game.pausedFrom !== "countdown")
          askConfirm(quitToMenuQuestion(), confirmQuitLabel(), quitToMenu);
        else quitToMenu();
      } else if (v === "local") {
        selectMode("vsbot");
        showScreen(ov, "vsbot");
      } else if (v === "online") {
        leaveLanMode();
        onlineSessionState.isLanMode = false;
        onlineSessionState.netMode = "supabase";
        initSupabase();
        showScreen(ov, "online-lobby");
      } else if (v === "lan") {
        showLanSetupScreen();
        showScreen(ov, "online-lobby");
      } else if (v === "play" || v === "again") {
        if (
          versusLobbyState.vsActive !== undefined &&
          versusLobbyState.vsActive &&
          versusLobbyState.vsMatchOver
        )
          vsStartMatch();
        else startCountdown();
      } else if (v === "restart") {
        if (game.state === "paused" && game.pausedFrom !== "countdown")
          askConfirm(restartGameQuestion(), confirmRestartLabel(), startCountdown);
        else startCountdown();
      } else if (v === "resume") togglePause();
      return blur(t);
    }
    if (t.closest(".step")) {
      const st = t.closest(".step");
      const s = st.dataset.s;
      if (t.classList.contains("tgl")) {
        if (s === "mouse") {
          bindingsState.mouseEnabled = !bindingsState.mouseEnabled;
          if (bindingsState.mouseEnabled) {
            fillMissing(bindingsState.bindings);
            rebuildReverse();
          }
          saveBindings();
          syncToggles();
          renderBindLists();
        } else if (s === "mousesteer") {
          bindingsState.mouseSteerOn = !bindingsState.mouseSteerOn;
          try {
            storage.set("tetris_mousesteer", bindingsState.mouseSteerOn ? "1" : "0");
          } catch (_) {
            log.debug("ui/screens.wireUI#7", _);
          }
          syncToggles();
        } else if (s === "bg") {
          bindingsState.bgEnabled = !bindingsState.bgEnabled;
          syncToggles();
          syncBg();
        } else if (s === "adaptive") {
          perfState.adaptive = !perfState.adaptive;
          syncToggles();
        }
        return blur(t);
      }
      if (t.dataset.rst !== undefined) {
        if (s === "das") configState.DAS = DEFAULTS.das;
        else if (s === "arr") configState.ARR = DEFAULTS.arr;
        else if (s === "sdf") configState.sdfIdx = DEFAULTS.sdf;
        else if (s === "fx") configState.fxStrength = DEFAULTS.fx;
        else if (s === "clearFx") configState.clearFx = DEFAULTS.clearFx;
        else if (s === "boardFlash") configState.boardFlash = DEFAULTS.boardFlash;
        else if (s === "grid") configState.gridVis = DEFAULTS.grid;
        else if (s === "swipeSens") configState.swipeSens = 5;
        else if (s === "ghostOpacity") bindingsState.ghostOpacity = 50;
        refreshOpts();
        return blur(t);
      }
      return blur(t);
    }
    if (t.id === "capOpenBtn" || t.id === "capOpenBtn2") {
      capOpen();
      return blur(t);
    }
    if (t.id === "capFileBtn") {
      $("capFileInput").click();
      return blur(t);
    }
    if (t.id === "capScreenBtn") {
      capFromScreen();
      return blur(t);
    }
    if (t.id === "capCamBtn") {
      capFromCamera();
      return blur(t);
    }
    if (t.id === "capSnapBtn") {
      capFreeze();
      return blur(t);
    }
    if (t.id === "capCancelLiveBtn") {
      capStopStream();
      capShowSources();
      capNote("");
      return blur(t);
    }
    if (t.id === "capRetakeBtn") {
      capRetake();
      return blur(t);
    }
    if (t.id === "capApplyBtn") {
      capApply();
      return blur(t);
    }
    if (t.id === "mirrorBtn") {
      mirrorBoard();
      return blur(t);
    }
    if (t.id === "fumenImportBtn") {
      fumenImport();
      return blur(t);
    }
    if (t.id === "fumenExportBtn") {
      fumenExport();
      return blur(t);
    }
    if (t.id === "rpToPracticeBtn") {
      replayToPractice();
      return blur(t);
    }
    if (t.id === "continueBtn") {
      resumeSession();
      return blur(t);
    }
    if (t.id === "installBtn") {
      runInstallFlow();
      return blur(t);
    }
    if (t.id === "themeBtn") {
      setTheme(document.documentElement.dataset.theme === "light" ? "dark" : "light");
      return blur(t);
    }
    if (t.id === "sndBtn") {
      toggleMute();
      return blur(t);
    }
    if (t.id === "pauseBtn") {
      togglePause();
      return blur(t);
    }
    blur(t);
  });
}
