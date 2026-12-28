/**
 * The play screen's geometry: the elements it is made of, how large the board and panels are for
 * the window and mode, and the outlines from which the blocks are painted. The limits of the
 * practice setup are applied here too.
 */
// @ts-nocheck
import { clock } from "../core/clock";
import { storage } from "../core/storage";
import { log } from "../core/logger";
import { HID, MOBILE, PRACTICE_DEFAULTS, clamp, configState } from "../core/config";
import { rgba, shade } from "../render/theme";
import { bindingsState } from "../input/bindings";
import { RESTART_HOLD_MS, game } from "../game/state";
import { drawHold, drawMini, drawNexts, drawThemePreview } from "../render/render";
import { startCountdown } from "../game/game";
import { fitAllStats, isBattle, menusState, presetScoreFont } from "./menus";
import { mpComputeU, versusLobbyState, vsGarbageMode } from "../versus/lobby";
import { resetGaugeCache } from "../versus/garbage";
import { layoutMp } from "../versus/rounds";
import { onlineSessionState } from "../net/online-session";
import { LIMITS } from "../core/limits";

/**
 * The elements and canvases of the play screen, with the caches and pending timers of its layout.
 */
export const layoutState = {
  wrap: undefined,
  bcv: undefined,
  g: undefined,
  holdCv: undefined,
  nextCvs: undefined,
  nextItems: undefined,
  elScore: undefined,
  elLevel: undefined,
  elLines: undefined,
  elTime: undefined,
  elPieces: undefined,
  elPps: undefined,
  pScoreH3: undefined,
  lvlK: undefined,
  lnK: undefined,
  comboChip: undefined,
  b2bChip: undefined,
  actionLine: undefined,
  bannerEl: undefined,
  headerEl: undefined,
  mainEl: undefined,
  colL: undefined,
  colR: undefined,
  restartHoldEl: undefined,
  restartHoldBar: undefined,
  dpr: 1,
  vw: 0,
  vh: 0,
  _panelUnitCache: null,
  _layoutSoonAt: 0,
  _layoutSoonT: null,
  _resizeRaf: null,
};

/** The element with this id. */
export const $ = (id) => document.getElementById(id);

/**
 * Brings every value of the practice setup within its limits, keeping each minimum at or below its
 * maximum.
 */
export function clampPractice() {
  configState.practice.level = clamp(
    Math.round(+configState.practice.level || 0),
    LIMITS.level.min,
    LIMITS.level.max,
  );
  configState.practice.width = clamp(
    Math.round(+configState.practice.width || 10),
    LIMITS.width.min,
    LIMITS.width.max,
  );
  configState.practice.height = clamp(
    Math.round(+configState.practice.height || 20),
    LIMITS.height.min,
    LIMITS.height.max,
  );
  configState.practice.garbage = clamp(
    Math.round(+configState.practice.garbage || 0),
    LIMITS.garbage.min,
    LIMITS.garbage.max,
  );
  configState.practice.mess = clamp(
    Math.round(+configState.practice.mess || 0),
    LIMITS.mess.min,
    LIMITS.mess.max,
  );
  configState.practice.autoIntervalMin = clamp(
    Math.round(+configState.practice.autoIntervalMin || 8),
    LIMITS.autoInterval.min,
    LIMITS.autoInterval.max,
  );
  configState.practice.autoIntervalMax = clamp(
    Math.round(+configState.practice.autoIntervalMax || 15),
    LIMITS.autoInterval.min,
    LIMITS.autoInterval.max,
  );
  if (configState.practice.autoIntervalMin > configState.practice.autoIntervalMax)
    configState.practice.autoIntervalMax = configState.practice.autoIntervalMin;
  configState.practice.autoMin = clamp(
    Math.round(+configState.practice.autoMin || 0),
    LIMITS.autoLines.min,
    LIMITS.autoLines.max,
  );
  configState.practice.autoMax = clamp(
    Math.round(+configState.practice.autoMax || 0),
    LIMITS.autoLines.min,
    LIMITS.autoLines.max,
  );
  if (configState.practice.autoMin > configState.practice.autoMax)
    configState.practice.autoMax = configState.practice.autoMin;
  configState.practice.levelUp = !!configState.practice.levelUp;
  configState.practice.disableHold = !!configState.practice.disableHold;
  configState.practice.infiniteHold = !!configState.practice.infiniteHold;
  configState.practice.disableLock = !!configState.practice.disableLock;
  configState.practice.autoGarbage = !!configState.practice.autoGarbage;
  if (document.body)
    document.body.classList.toggle(
      "practice-default",
      configState.mode === "practice" && configState.practice.height === 20,
    );
}

/** Stores the practice setup. */
export function savePractice() {
  try {
    storage.set("tetris_practice", JSON.stringify(configState.practice));
  } catch (_) {
    log.debug("ui/layout.savePractice", _);
  }
}

/**
 * Reads the stored practice setup over the defaults, converting the older single garbage interval,
 * and clamps it.
 */
export function loadPractice() {
  try {
    const o = JSON.parse(storage.get("tetris_practice"));
    if (o && typeof o === "object") {
      configState.practice = { ...PRACTICE_DEFAULTS, ...o };
      if (o.autoInterval !== undefined && o.autoIntervalMin === undefined) {
        configState.practice.autoIntervalMin = o.autoInterval;
        configState.practice.autoIntervalMax = o.autoInterval;
      }
    }
  } catch (e) {
    log.debug("loadPractice", e);
  }
  clampPractice();
}

/**
 * Tells the stylesheet the board's columns, rows and side panel width for the current mode, through
 * variables and classes on the page.
 */
export function applyGeometry() {
  let sideU;
  if (configState.mode === "wide") sideU = MOBILE.matches ? 4 : 5;
  else if (configState.mode === "vsbot") sideU = MOBILE.matches ? 3.2 : 4;
  else sideU = MOBILE.matches ? 3.2 : 5;
  document.body.style.setProperty("--cols", configState.COLS);
  document.body.style.setProperty("--vis", configState.VIS);
  document.body.style.setProperty("--vdiv", configState.VIS + 4.3);
  document.body.style.setProperty("--sideU", sideU);
  document.body.style.setProperty("--gapU", 0.7);
  document.body.classList.toggle("practice", configState.mode === "practice");
  document.body.classList.toggle("wide", configState.mode === "wide");
  document.body.classList.toggle("vsbot", configState.mode === "vsbot");
  document.body.classList.toggle(
    "practice-default",
    configState.mode === "practice" && configState.practice.height === 20,
  );
}

function positionRestartHold() {
  if (!layoutState.restartHoldEl) return;
  const r = layoutState.wrap.getBoundingClientRect();
  layoutState.restartHoldEl.style.left = r.left + "px";
  layoutState.restartHoldEl.style.width = r.width + "px";
  layoutState.restartHoldEl.style.top = r.bottom + 2 + "px";
}

function showRestartHold() {
  if (!layoutState.restartHoldEl) return;
  positionRestartHold();
  layoutState.restartHoldEl.style.display = "block";
  if (layoutState.restartHoldBar) layoutState.restartHoldBar.style.width = "0%";
}

function hideRestartHold() {
  if (!layoutState.restartHoldEl) return;
  layoutState.restartHoldEl.style.display = "none";
  if (layoutState.restartHoldBar) layoutState.restartHoldBar.style.width = "0%";
}

/** Starts the hold-to-restart gauge. Not in the menu and not in an online game. */
export function beginRestartHold() {
  if (game.state === "menu") return;
  if (onlineSessionState.isOnlineGame !== undefined && onlineSessionState.isOnlineGame) return;
  if (game.restartHoldState.active) return;
  game.restartHoldState.active = true;
  game.restartHoldState.start = clock.now();
  showRestartHold();
  updateRestartHold();
}

/** Stops the hold-to-restart gauge when the key is let go. */
export function cancelRestartHold() {
  if (!game.restartHoldState.active) return;
  game.restartHoldState.active = false;
  if (game.restartHoldState.raf) cancelAnimationFrame(game.restartHoldState.raf);
  game.restartHoldState.raf = null;
  hideRestartHold();
}

function updateRestartHold() {
  if (!game.restartHoldState.active) return;
  positionRestartHold();
  const elapsed = clock.now() - game.restartHoldState.start;
  const p = Math.min(1, elapsed / RESTART_HOLD_MS);
  if (layoutState.restartHoldBar) layoutState.restartHoldBar.style.width = p * 100 + "%";
  if (p >= 1) {
    game.restartHoldState.active = false;
    game.restartHoldState.raf = null;
    hideRestartHold();
    startCountdown();
    return;
  }
  game.restartHoldState.raf = requestAnimationFrame(updateRestartHold);
}

function panelUnit() {
  if (layoutState._panelUnitCache !== null) return layoutState._panelUnitCache;
  const sample = document.querySelector(".panel");
  if (sample) {
    const pt = parseFloat(getComputedStyle(sample).paddingTop);
    if (pt > 0) {
      layoutState._panelUnitCache = pt / 0.34;
      return layoutState._panelUnitCache;
    }
  }
  return game.CELL;
}

/** Sizes the canvases of the piece picker to their buttons and draws the pieces. */
export function layoutPieceModal() {
  document.querySelectorAll("#pieceGrid .piece-btn").forEach((b) => {
    const cv = b.querySelector("canvas");
    if (!cv) return;
    const r = b.getBoundingClientRect();
    const w = Math.max(1, r.width - 10),
      h = Math.max(1, r.height - 10);
    cv.width = Math.round(w * layoutState.dpr);
    cv.height = Math.round(h * layoutState.dpr);
    const idx = +b.dataset.idx;
    drawMini(cv, idx, 1, Math.min(w, h) / 5);
  });
}

/** Measures the window, sizes the board, hold and next canvases to it and draws them again. */
export function layout() {
  menusState._fitEpoch++;
  layoutState._panelUnitCache = null;
  const _vsOn = versusLobbyState.vsActive !== undefined && versusLobbyState.vsActive;
  layoutState.dpr = Math.min(
    window.devicePixelRatio || 1,
    MOBILE.matches ? (_vsOn ? 1.25 : 1.5) : 2,
  );
  resetGaugeCache();
  if (MOBILE.matches) {
    if (!bindingsState.touchBtnsOn) document.body.style.setProperty("--barH", "0px");
    else document.body.style.removeProperty("--barH");
  }
  if (versusLobbyState.vsActive !== undefined && versusLobbyState.vsActive) mpComputeU();
  const ww = layoutState.wrap.clientWidth;
  layoutState.vw = ww;
  game.CELL = ww / Math.max(1, configState.COLS);
  game.MINI = panelUnit();
  layoutState.vh = game.CELL * configState.ROWS;
  layoutState.bcv.style.width = layoutState.vw + "px";
  layoutState.bcv.style.height = layoutState.vh + 2 * game.CELL + "px";
  layoutState.bcv.style.top = -HID * game.CELL - 2 * game.CELL + "px";
  const _bw = Math.round(layoutState.vw * layoutState.dpr),
    _bh = Math.round((layoutState.vh + 2 * game.CELL) * layoutState.dpr);
  if (layoutState.bcv.width !== _bw) layoutState.bcv.width = _bw;
  if (layoutState.bcv.height !== _bh) layoutState.bcv.height = _bh;
  const _sm = document.body.classList.contains("splitMob") ? 3.5 : 2.4;
  const slot = Math.max(2, Math.round(_sm * game.MINI));
  layoutState.nextItems.forEach((it) => {
    it.style.height = slot + "px";
  });
  layoutState.holdCv.style.height = slot + "px";
  [layoutState.holdCv, ...layoutState.nextCvs].forEach((cv) => {
    const q = cv.getBoundingClientRect();
    cv.width = Math.round(q.width * layoutState.dpr);
    cv.height = Math.round(q.height * layoutState.dpr);
  });
  presetScoreFont(layoutState.elScore, isBattle() ? "999" : "9,999,999");
  presetScoreFont(
    $("botScore"),
    versusLobbyState.vsActive !== undefined && versusLobbyState.vsActive && vsGarbageMode()
      ? "999"
      : "9,999,999,999",
  );
  drawHold();
  drawNexts();
  drawThemePreview();
  fitAllStats();
  balanceVertical();
  layoutPieceModal();
  layoutMp(slot);
}

/**
 * Lays out again in `ms` milliseconds. All callers share one timer: a request due later than the
 * waiting one replaces it, and one due sooner is dropped.
 */
export function layoutSoon(ms) {
  const at = clock.now() + (ms || 0);
  if (layoutState._layoutSoonT != null && at <= layoutState._layoutSoonAt) return;
  layoutState._layoutSoonAt = at;
  if (layoutState._layoutSoonT != null) clearTimeout(layoutState._layoutSoonT);
  layoutState._layoutSoonT = setTimeout(
    function () {
      layoutState._layoutSoonT = null;
      layoutState._layoutSoonAt = 0;
      layout();
      if (versusLobbyState.vsActive !== undefined && versusLobbyState.vsActive) layoutMp();
    },
    Math.max(16, at - clock.now()),
  );
}

/**
 * Lays out again after `ms` milliseconds (450 by default) if a game or match is on. A new call
 * restarts the wait.
 */
export function trackHdr(ms) {
  clearTimeout(trackHdr._t);
  trackHdr._t = setTimeout(() => {
    if (
      (versusLobbyState.vsActive !== undefined && versusLobbyState.vsActive) ||
      game.state === "playing" ||
      game.state === "countdown"
    )
      layout();
  }, ms || 450);
}

/**
 * Centres the board in the height below the header, for solo play on a desktop with the board at
 * its standard size. Otherwise removes that padding; a split phone layout is left as it is.
 */
export function balanceVertical() {
  if (configState._balancePending) return;
  if (MOBILE.matches) {
    if (!document.body.classList.contains("splitMob")) {
      layoutState.mainEl.style.paddingTop = "";
      layoutState.mainEl.style.alignContent = "";
    }
    return;
  }

  if (versusLobbyState.vsActive !== undefined && versusLobbyState.vsActive) {
    layoutState.mainEl.style.paddingTop = "";
    layoutState.mainEl.style.alignContent = "";
    return;
  }
  const practiceDefault = configState.mode === "practice" && configState.practice.height === 20;
  if (
    (configState.mode === "practice" && !practiceDefault) ||
    configState.mode === "vsbot" ||
    configState.mode === "wide"
  ) {
    layoutState.mainEl.style.paddingTop = "";
    layoutState.mainEl.style.alignContent = "";
    return;
  }

  const cs = getComputedStyle(layoutState.mainEl);
  const padB = parseFloat(cs.paddingBottom) || 0;
  const screenH = layoutState.mainEl.clientHeight;
  const hdrB = layoutState.headerEl.getBoundingClientRect().bottom;
  const boardPx = layoutState.wrap.clientHeight;
  if (boardPx < 20) return;
  const contentPx =
    configState.mode === "practice"
      ? Math.max(boardPx, layoutState.colL.offsetHeight, layoutState.colR.offsetHeight)
      : boardPx;

  const desired = hdrB + (screenH - hdrB - contentPx) / 2;
  const lower = hdrB + 3 * game.CELL + 6;
  const upper = screenH - contentPx - padB - 6;

  const _bvPad = Math.max(lower, Math.min(upper, desired));
  const _bvCur = parseFloat(layoutState.mainEl.style.paddingTop) || 0;
  if (layoutState.mainEl.style.paddingTop && Math.abs(_bvPad - _bvCur) < 2) return;
  layoutState.mainEl.style.paddingTop = Math.round(_bvPad) + "px";
  layoutState.mainEl.style.alignContent = "start";
}

/** Starts a new path holding a rounded rectangle; an empty one if it has no area. */
export function rr(c, x, y, w, h, r) {
  c.beginPath();
  if (!(w > 0) || !(h > 0)) return;
  if (c.roundRect) {
    c.roundRect(x, y, w, h, Math.max(0, r));
  } else {
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
}

/** Starts the path of one cell drawn in the block shape `sh`. */
export function shapeRR(c, x, y, w, h, sh) {
  let ins, r;
  if (sh === "flat") {
    ins = 0;
    r = 0;
  } else if (sh === "square") {
    ins = 1;
    r = 0;
  } else if (sh === "circle") {
    ins = 1;
    r = Math.max(3, w * 0.44);
  } else if (sh === "tile") {
    ins = Math.max(1.5, w * 0.06);
    r = Math.max(1, w * 0.05);
  } else {
    ins = 1;
    r = Math.max(2, w * 0.16);
  }
  const px = x + ins,
    py = y + ins,
    pw = w - ins * 2,
    ph = h - ins * 2;
  const rad = Math.min(r, pw / 2);
  rr(c, px, py, pw, ph, rad);
}

/**
 * A group of touching cells of one colour: its cells, the edges of its outline as segments and as a
 * path, and its bounds, all in cell units.
 */
export function makeComponent(cells, v) {
  const set = new Set();
  for (const [x, y] of cells) set.add(x + "," + y);
  const segs = [];
  let x0 = 1e9,
    y0 = 1e9,
    x1 = -1e9,
    y1 = -1e9;
  for (const [x, y] of cells) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x + 1 > x1) x1 = x + 1;
    if (y + 1 > y1) y1 = y + 1;
    if (!set.has(x - 1 + "," + y)) segs.push({ d: "l", x1: x, y1: y, x2: x, y2: y + 1 });
    if (!set.has(x + 1 + "," + y)) segs.push({ d: "r", x1: x + 1, y1: y, x2: x + 1, y2: y + 1 });
    if (!set.has(x + "," + (y - 1))) segs.push({ d: "t", x1: x, y1: y, x2: x + 1, y2: y });
    if (!set.has(x + "," + (y + 1))) segs.push({ d: "b", x1: x, y1: y + 1, x2: x + 1, y2: y + 1 });
  }
  return { v, set, segs, path: segsToPath(segs), x0, y0, x1, y1 };
}

function segsToPath(segs) {
  const path = new Path2D();
  const n = segs.length;
  const used = new Uint8Array(n);
  const adj = new Map();
  const pk = (x, y) => x + "," + y;
  for (let i = 0; i < n; i++) {
    const s = segs[i];
    const a = pk(s.x1, s.y1),
      b = pk(s.x2, s.y2);
    if (!adj.has(a)) adj.set(a, []);
    adj.get(a).push(i);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(b).push(i);
  }
  for (let i = 0; i < n; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const s0 = segs[i];
    path.moveTo(s0.x1, s0.y1);
    let cx = s0.x2,
      cy = s0.y2,
      prev = i;
    path.lineTo(cx, cy);
    let guard = 0;
    while (guard++ <= n) {
      if (cx === s0.x1 && cy === s0.y1) break;
      const list = adj.get(pk(cx, cy));
      let next = -1;
      if (list)
        for (const j of list) {
          if (j !== prev && !used[j]) {
            next = j;
            break;
          }
        }
      if (next < 0) break;
      used[next] = 1;
      const s = segs[next];
      if (s.x1 === cx && s.y1 === cy) {
        cx = s.x2;
        cy = s.y2;
      } else {
        cx = s.x1;
        cy = s.y1;
      }
      path.lineTo(cx, cy);
      prev = next;
    }
    path.closePath();
  }
  return path;
}

// Per shape: corner size in cells, rounded or straight, and which corners get it.
const CORNERS = {
  angle: [0.34, false, (x, y) => x * y > 0],
  rounded: [0.16, true],
  square: [0, false],
  circle: [0.44, true],
  tile: [0.06, true],
};

/** The outline of a group with the chosen shape's corners, slightly inset. */
export function shapedPath(comp, shape) {
  if (shape === "flat") return comp.path;
  if (comp.shapedKey === shape) return comp.shaped;
  const [size, round, pick] = CORNERS[shape] || CORNERS.rounded;
  const next = new Map();
  for (const s of comp.segs) {
    let a = [s.x1, s.y1],
      b = [s.x2, s.y2];
    if (s.d === "b" || s.d === "l") [a, b] = [b, a];
    if (!next.has(a.join())) next.set(a.join(), []);
    next.get(a.join()).push(b);
  }
  const path = new Path2D(),
    edges = [],
    loops = [];
  let ring;
  // Bevel light comes from the top left, so each edge is tagged by the way it faces.
  const edge = ([x1, y1], [x2, y2]) => {
    if (x1 === x2 && y1 === y2) return;
    ring.push([x1, y1]);
    const ox = y2 - y1,
      oy = x1 - x2;
    const d = oy < -0.001 ? "t" : oy > 0.001 ? "b" : ox < 0 ? "l" : "r";
    edges.push({ x1, y1, x2, y2, d });
  };
  for (const [key, list] of next) {
    while (list.length) {
      const loop = [key.split(",").map(Number)];
      for (let q = list.pop(); q.join() !== key; q = next.get(q.join()).pop()) loop.push(q);
      const n = loop.length;
      const pts = loop.filter((v, i) => {
        const a = loop[(i + n - 1) % n],
          b = loop[(i + 1) % n];
        return (a[0] - v[0]) * (b[1] - v[1]) !== (a[1] - v[1]) * (b[0] - v[0]);
      });
      let first, last;
      loops.push((ring = []));
      pts.forEach((v, i) => {
        const a = pts[(i + pts.length - 1) % pts.length],
          b = pts[(i + 1) % pts.length];
        const dx = Math.sign(v[0] - a[0]),
          dy = Math.sign(v[1] - a[1]),
          fx = Math.sign(b[0] - v[0]),
          fy = Math.sign(b[1] - v[1]);
        const ix = -dy - fy,
          iy = dx + fx;
        const X = v[0] + 0.045 * ix,
          Y = v[1] + 0.045 * iy;
        const k = dx * fy - dy * fx > 0 && (!pick || pick(-ix, -iy)) ? size : 0;
        path[i ? "lineTo" : "moveTo"](X - dx * k, Y - dy * k);
        if (round) path.quadraticCurveTo(X, Y, X + fx * k, Y + fy * k);
        else path.lineTo(X + fx * k, Y + fy * k);
        const p = [X - dx * k, Y - dy * k],
          q = [X + fx * k, Y + fy * k];
        if (last) edge(last, p);
        else first = p;
        edge(p, q);
        last = q;
      });
      edge(last, first);
      path.closePath();
    }
  }
  comp.shapedKey = shape;
  comp.shaped = path;
  comp.shapedSegs = edges;
  comp.shapedLoops = loops;
  return path;
}

/** Bevel faces that meet exactly at every corner, cut ones included. */
function paintMitredBevel(c, loops, col) {
  const lit = new Path2D(),
    dim = new Path2D();
  for (const ring of loops) {
    const n = ring.length;
    // Inward normal of the edge that starts at point i.
    const normals = ring.map(([x, y], i) => {
      const [x2, y2] = ring[(i + 1) % n];
      const len = Math.hypot(x2 - x, y2 - y);
      return [(y - y2) / len, (x2 - x) / len];
    });
    const inner = ring.map(([x, y], i) => {
      const [ax, ay] = normals[(i + n - 1) % n],
        [bx, by] = normals[i];
      const k = 0.14 / (1 + ax * bx + ay * by);
      return [x + (ax + bx) * k, y + (ay + by) * k];
    });
    ring.forEach((p, i) => {
      const j = (i + 1) % n,
        [nx, ny] = normals[i];
      const face = ny > 0.001 || (Math.abs(ny) <= 0.001 && nx > 0) ? lit : dim;
      face.moveTo(p[0], p[1]);
      face.lineTo(ring[j][0], ring[j][1]);
      face.lineTo(inner[j][0], inner[j][1]);
      face.lineTo(inner[i][0], inner[i][1]);
      face.closePath();
    });
  }
  c.save();
  c.globalAlpha *= 0.5;
  c.fillStyle = col.hi;
  c.fill(lit);
  c.fillStyle = col.lo;
  c.fill(dim);
  c.restore();
}

/** Paints one group of cells as a single joined block in the chosen finish. */
export function paintFlatComponent(c, comp, col) {
  const { x0, y0, x1, y1 } = comp;
  const path = shapedPath(comp, configState.blockShape);
  const segs = configState.blockShape === "flat" ? comp.segs : comp.shapedSegs;
  const w = x1 - x0,
    h = y1 - y0;
  const fin = configState.blockStyle;
  if (fin === "outline") {
    c.save();
    c.globalAlpha *= 0.16;
    c.fillStyle = col.base;
    c.fill(path, "evenodd");
    c.restore();
    c.save();
    c.clip(path, "evenodd");
    c.strokeStyle = col.base;
    c.lineWidth = 0.2;
    c.shadowColor = col.base;
    c.shadowBlur = c.getTransform().a * 0.25;
    c.stroke(path);
    c.restore();
  } else if (fin === "brick") {
    c.fillStyle = col.base;
    c.fill(path, "evenodd");
    const g = c.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, "rgba(255,255,255,.25)");
    g.addColorStop(0.5, "rgba(255,255,255,0)");
    g.addColorStop(1, "rgba(0,0,0,.25)");
    c.fillStyle = g;
    c.fill(path, "evenodd");
    const dot = (x, y, style) => {
      c.fillStyle = style;
      c.beginPath();
      c.arc(x, y, 0.27, 0, 7);
      c.fill();
    };
    c.strokeStyle = "rgba(255,255,255,.5)";
    c.lineWidth = 0.05;
    for (const key of comp.set) {
      const [x, y] = key.split(",").map(Number);
      dot(x + 0.5, y + 0.58, "rgba(0,0,0,.35)");
      dot(x + 0.5, y + 0.5, col.base);
      c.beginPath();
      c.arc(x + 0.5, y + 0.5, 0.23, 3.4, 6);
      c.stroke();
    }
  } else if (fin === "bevel" && configState.blockShape !== "flat") {
    c.fillStyle = col.base;
    c.fill(path, "evenodd");
    paintMitredBevel(c, comp.shapedLoops, col);
  } else if (fin === "bevel") {
    c.fillStyle = col.base;
    c.fill(path, "evenodd");
    c.save();
    c.clip(path, "evenodd");
    c.lineCap = "butt";
    c.lineWidth = 0.28;
    c.beginPath();
    for (const s of segs)
      if (s.d === "t" || s.d === "l") {
        c.moveTo(s.x1, s.y1);
        c.lineTo(s.x2, s.y2);
      }
    c.strokeStyle = col.hi;
    c.globalAlpha = 0.5;
    c.stroke();
    c.beginPath();
    for (const s of segs)
      if (s.d === "b" || s.d === "r") {
        c.moveTo(s.x1, s.y1);
        c.lineTo(s.x2, s.y2);
      }
    c.strokeStyle = col.lo;
    c.stroke();
    c.restore();
  } else if (fin === "glossy") {
    const gr = c.createLinearGradient(0, y0, 0, y1);
    gr.addColorStop(0, shade(col.base, 0.55));
    gr.addColorStop(0.38, col.base);
    gr.addColorStop(1, shade(col.base, -0.45));
    c.fillStyle = gr;
    c.fill(path, "evenodd");
    c.save();
    c.clip(path, "evenodd");
    c.globalAlpha = 0.3;
    c.fillStyle = "#fff";
    c.fillRect(x0, y0 + h * 0.05, w, h * 0.22);
    c.restore();
  } else if (fin === "glassy") {
    c.save();
    c.globalAlpha = 0.3;
    c.fillStyle = col.base;
    c.fill(path, "evenodd");
    c.restore();
    const lg = c.createLinearGradient(0, y0, 0, y1);
    lg.addColorStop(0, "rgba(255,255,255,.26)");
    lg.addColorStop(1, "rgba(255,255,255,.10)");
    c.fillStyle = lg;
    c.fill(path, "evenodd");
    c.save();
    c.globalAlpha = 0.6;
    c.strokeStyle = rgba(col.base, 0.85);
    c.lineWidth = 0.06;
    c.stroke(path);
    c.restore();
  } else {
    c.fillStyle = col.base;
    c.fill(path, "evenodd");
  }
}

/**
 * Splits a board (the current one by default) into groups of side-by-side cells of the same colour.
 */
export function computeFlatComponents(bd) {
  bd = bd || game.board;
  const comps = [];
  const seen = new Uint8Array(configState.ROWS * configState.COLS);
  for (let y = 0; y < configState.ROWS; y++)
    for (let x = 0; x < configState.COLS; x++) {
      const v = bd[y][x];
      if (!v || seen[y * configState.COLS + x]) continue;
      const cells = [];
      const q = [[x, y]];
      seen[y * configState.COLS + x] = 1;
      while (q.length) {
        const [cx, cy] = q.pop();
        cells.push([cx, cy]);
        const nb = [
          [cx - 1, cy],
          [cx + 1, cy],
          [cx, cy - 1],
          [cx, cy + 1],
        ];
        for (const [nx, ny] of nb) {
          if (nx < 0 || nx >= configState.COLS || ny < 0 || ny >= configState.ROWS) continue;
          const i = ny * configState.COLS + nx;
          if (!seen[i] && bd[ny][nx] === v) {
            seen[i] = 1;
            q.push([nx, ny]);
          }
        }
      }
      comps.push(makeComponent(cells, v));
    }
  return comps;
}
