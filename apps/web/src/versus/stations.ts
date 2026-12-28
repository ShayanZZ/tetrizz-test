/**
 * One player’s board in a match (a "station"): pieces, input, effects and drawing.
 */
// @ts-nocheck
import { markDropTrail } from "../render/drop-trail";
import { pulseBoard } from "../render/board-light";
import { fxRandom } from "../core/random";
import { formatFixed, formatInt, formatNumber, tPlain } from "../i18n";
import { actionSubText, perfectClearText } from "../game/action-labels";
import { PIECES, calcAttack, calcLockScore, tryRotateOn } from "@tetrizz/core";
import {
  HID,
  LOCK_MS,
  MAX_RESETS,
  MOBILE,
  isReducedMotion,
  SDF_OPTS,
  SPRINT_LINES,
  ULTRA_MS,
  clamp,
  clearScale,
  configState,
  softMs,
  dims,
} from "../core/config";
import { emitEvent } from "../core/events";
import { rgba, themeState } from "../render/theme";
import { game, partPool } from "../game/state";
import {
  CLEARV0,
  CLEARV_PER,
  DROPV,
  LEAN,
  SFX,
  SPINR,
  collideOn,
  findFullRows,
  fxNorm,
  fxf,
  levelForLines,
  pcAfterClear,
  spliceRows,
  detectSpinOn,
} from "../engine/engine";
import { layoutState } from "../ui/layout";
import { bannerStay, drawMini, setBannerEl, spawnXFor, updateChipsFor } from "../render/render";
import { fmtTime, updateStatsCore } from "../ui/menus";
import { swipeCancelSoft } from "../ui/controls";
import { MP, onSpawnIdx, versusLobbyState, vsGarbageMode } from "./lobby";
import {
  calcLockLabel,
  consumeIdx,
  ensureStream,
  insertActiveIdx,
  refreshQueuesAll,
  sendAttack,
  stTopOut,
  vsMult,
} from "./garbage";
import { drawFieldTo } from "../input/touch";
import { perfState } from "../core/metrics";
import { onlineSessionState } from "../net/online-session";
import { onlineSyncState } from "../net/online-sync";

/** Whether a piece’s cells would collide on a station’s board. */
export function stCollide(st, cells, x, y) {
  return collideOn(st.board, cells, x, y);
}

/** Nudges a station’s board in response to a move, unless effects are reduced. */
export function stFxKick(st, dx, dy, dr) {
  emitEvent("stFxKick", { i: st ? st.idx : -1, dx: dx, dy: dy, dr: dr });
  if (configState.fxStrength <= 0 || isReducedMotion() || perfState.tier >= 2) return;
  const f = fxf();
  const gm = MOBILE.matches ? 11 : 18;
  const kx = clamp(dx * f, -1000, 1000),
    ky = clamp(dy * f, -1700, 1700),
    kr = clamp(dr * f, -260, 260);
  if (kx) {
    const gx = 1 - clamp(Math.abs(st.fx.x) / gm, 0, 1);
    st.fx.vx = clamp(st.fx.vx + kx * gx, -Math.abs(kx), Math.abs(kx));
  }
  if (ky) {
    const gy = 1 - clamp(Math.abs(st.fx.y) / gm, 0, 1);
    st.fx.vy = clamp(st.fx.vy + ky * gy, -Math.abs(ky), Math.abs(ky));
  }
  if (kr) st.fx.vr = clamp(st.fx.vr + kr, -Math.abs(kr), Math.abs(kr));
}

/** Twists a station’s board in response to a rotation. */
export function stFxSpin(st, dir) {
  emitEvent("stFxSpin", { i: st ? st.idx : -1, dir: dir });
  if (configState.fxStrength <= 0 || !dir) return;
  const s = fxNorm();
  const target = dir * SPINR * (0.55 + 0.75 * s);
  st.fx.vr += (target - st.fx.vr) * 0.6;
}

/** Marks a station whose stack is close to the top. */
export function stCheckDanger(st) {
  if (!st) return;
  if (!st.alive) {
    if (st.wrapEl) st.wrapEl.classList.remove("danger");
    return;
  }
  let top = configState.ROWS;
  outer: for (let y = 0; y < configState.ROWS; y++)
    for (let x = 0; x < configState.COLS; x++)
      if (st.board[y][x]) {
        top = y;
        break outer;
      }
  if (st.wrapEl) st.wrapEl.classList.toggle("danger", top < HID + 5 && st.alive);
}

/** Shows an action text (such as a clear or a spin) on a station. */
export function showStAction(st, title, sub, cls, color) {
  emitEvent("showStAction", {
    i: st ? st.idx : -1,
    title: title,
    sub: sub || "",
    cls: cls || "",
    color: color || "",
  });
  const el = st.actionEl;
  if (!el) return;
  if (st.idx === 0) {
    onlineSyncState._myActSeq++;
    onlineSyncState._myLastAct = {
      t: title,
      s: sub || "",
      c: cls || "",
      col: color || "",
      seq: onlineSyncState._myActSeq,
    };
  }
  const stx = color ? ` style="color:${color};text-shadow:0 0 16px ${rgba(color, 0.6)}"` : "";
  el.innerHTML =
    `<span class="at"${stx}>${title}</span>` + (sub ? `<span class="pts">${sub}</span>` : "");
  el.className = "action " + (cls || "");
  el.parentElement.classList.add("has-action");
  void el.offsetWidth;
  el.classList.remove("out");
  el.classList.add("in");
  clearTimeout(st.actionT);
  st.actionT = setTimeout(() => {
    el.classList.remove("in");
    el.classList.add("out");
    setTimeout(() => {
      el.className = "action";
      el.parentElement.classList.remove("has-action");
    }, 260);
  }, 2200);
}

/** Removes a station’s action text. */
export function hideStAction(st) {
  const el = st.actionEl;
  if (!el) return;
  clearTimeout(st.actionT);
  el.className = "action";
  el.innerHTML = "";
  el.parentElement.classList.remove("has-action");
}

/** Shows a short banner over a station. */
export function stBanner(st, txt, color, cls) {
  if (!st) return;
  emitEvent("stBanner", { i: st.idx, txt: txt, color: color || "", cls: cls || "" });
  let t = txt,
    cc = cls;
  if (txt === tPlain("banner.perfectClear")) {
    cc = "pc";
    if (configState.COLS <= 4) {
      t = perfectClearText(true);
      cc = "pc2";
    }
  }
  if (st.idx === 0) {
    setBannerEl(layoutState.bannerEl, t, color, cc);
  } else {
    setBannerEl(st.bannerEl, t, color, cc);
  }
  if (cc === "pc" || cc === "pc2") fitBanner(st.idx === 0 ? layoutState.bannerEl : st.bannerEl);
}

function fitBanner(el) {
  if (!el) return;
  el.style.fontSize = "";
  const pw = el.clientWidth;
  if (!pw) return;
  let fs = parseFloat(getComputedStyle(el).fontSize);
  for (let i = 0; i < 14 && el.scrollWidth > pw + 0.5 && fs > 5; i++) {
    fs = fs * (pw / el.scrollWidth) * 0.96;
    el.style.fontSize = Math.max(5, fs).toFixed(1) + "px";
  }
}

/** Shows a banner that stays over a station. */
export function stBannerStay(st, txt, color, cls) {
  if (!st) return;
  if (st.idx === 0) {
    bannerStay(layoutState.bannerEl, txt, color, cls);
    return;
  }
  bannerStay(st.bannerEl, txt, color, cls);
}

/** Shows the same banner on every station. */
export function mpBannerAll(txt, color, cls) {
  if (versusLobbyState.vsActive === undefined || !versusLobbyState.vsActive || !MP.stations.length)
    return;
  for (const st of MP.stations) stBanner(st, txt, color, cls);
}

/** Updates a station’s combo and back-to-back chips. */
export function stUpdateChips(st) {
  updateChipsFor(st.combo, st.b2b, st.comboEl, st.b2bEl);
}

function apmFor(sent, t) {
  return t < 1500 ? formatFixed(0, 1) : formatFixed((sent * 60000) / t, 1);
}

/** Updates a station’s figures; battle modes show lines sent and attack per minute. */
export function stUpdateStats(st) {
  if (!st || !st.scoreEl) return;
  const battle = vsGarbageMode();
  const scoreVal = battle ? formatInt(st.sent) : formatNumber(st.score);
  const levelVal = battle ? apmFor(st.sent, st.timeMs) : formatInt(st.level);
  const linesVal =
    versusLobbyState.vs.submode === "sprint"
      ? formatInt(st.lines) + "/" + formatInt(SPRINT_LINES)
      : formatInt(st.lines);
  updateStatsCore(
    st.scoreH3El,
    st.lvlKEl,
    st.lnKEl,
    st.scoreEl,
    st.levelEl,
    st.linesEl,
    st.piecesEl,
    st.timeEl,
    st.ppsEl,
    scoreVal,
    levelVal,
    linesVal,
    formatInt(st.pieces),
    versusLobbyState.vs.submode === "ultra"
      ? fmtTime(Math.max(0, ULTRA_MS - st.timeMs))
      : fmtTime(st.timeMs),
    st.timeMs > 500 ? formatFixed(st.pieces / (st.timeMs / 1000), 2) : formatFixed(0, 2),
    battle,
    versusLobbyState.vs.submode === "sprint",
    versusLobbyState.vs.submode === "ultra",
  );
}

/** Draws a station’s held piece, dimmed when hold is used up. */
export function drawStHold(st) {
  if (!st || !st.holdCv) return;
  drawMini(st.holdCv, st.hold, st.holdUsed ? 0.35 : 1, Math.max(6, st.cellPx * 0.8));
  st.holdCv.classList.toggle("used", st.holdUsed);
}

/** Draws a station’s NEXT previews. */
export function drawStNexts(st) {
  if (!st || !st.nextCvs) return;
  st.nextCvs.forEach((cv, i) => {
    if (cv) drawMini(cv, i < st.queue.length ? st.queue[i] : null, 1, Math.max(6, st.cellPx * 0.8));
  });
}

/** Shows or hides the level panel, which only local bots have. */
export function stLevelPanelShow(st) {
  if (!st || !st.lvlPanelEl) return;
  const show = st.isBot && !onlineSessionState.isOnlineGame && !onlineSessionState.isSpectator;
  if (!show) {
    st.lvlPanelEl.style.display = "none";
    return;
  }
  st.lvlPanelEl.style.display = "";
  if (st.lvlValEl) st.lvlValEl.textContent = st._lvlShown || "";
}

/** Fills a local bot’s level panel. */
export function stUpdateLevelPanel(st) {
  if (!st || !st.lvlPanelEl) return;
  if (!st.isBot || onlineSessionState.isOnlineGame || onlineSessionState.isSpectator) {
    st.lvlPanelEl.style.display = "none";
    return;
  }
  const p = versusLobbyState.vs.players[st.slot];
  const lv = p && typeof p.diff === "number" ? p.diff : versusLobbyState.vs.diff;
  if (st._lvlShown !== lv) {
    st._lvlShown = lv;
    if (st.lvlValEl) st.lvlValEl.textContent = lv;
  }
  st.lvlPanelEl.style.display = "";
}

/** Draws one station’s board and pieces. */
export function renderStation(st) {
  if (!st || !st.ctx || !st.cvEl) return;
  const w = st.cvEl.width / layoutState.dpr,
    h = st.cvEl.height / layoutState.dpr;
  if (w < 2 || h < 2 || !(st.cellPx > 0.5)) return;
  if (!st.board || !st.board[0]) {
    st.ctx.setTransform(layoutState.dpr, 0, 0, layoutState.dpr, 0, 0);
    st.ctx.clearRect(0, 0, w, h);
    return;
  }
  const pObj = st.piece;
  drawFieldTo(
    st.ctx,
    st.board,
    pObj,
    st.particles,
    st.cellPx,
    w,
    h,
    st.wrapEl && st.wrapEl.classList.contains("danger") && !st.wrapEl.classList.contains("lost"),
    (c, x, y) => stCollide(st, c, x, y),
  );
}

/** Draws every station while the page is visible. */
export function mpRender() {
  if (document.hidden) return;
  if (!versusLobbyState.vsActive || !MP.stations.length) return;
  for (const st of MP.stations) renderStation(st);
}

/** Spawns a particle burst at a point of a station’s board. */
export function stBurstAt(st, cx, cy, idx, n, up, power) {
  const s = clearScale();
  if (s <= 0 || n <= 0) return;
  const scale = Math.min(2, s);
  let count = Math.max(1, Math.round(n * scale));
  const cap = MOBILE.matches ? 120 : 260;
  const room = cap - st.particles.length;
  if (room <= 0) return;
  if (count > room) count = room;
  const sizeScale = 0.7 + 0.3 * scale;
  for (let i = 0; i < count; i++) {
    let p;
    if (game.partPoolUsed < partPool.length) {
      p = partPool[game.partPoolUsed++];
    } else {
      p = { px: 0, py: 0, vx: 0, vy: 0, life: 0, max: 1, size: 0, col: "" };
    }
    p.px = cx + 0.5;
    p.py = cy + 0.5;
    p.vx = (fxRandom() * 2 - 1) * 6 * power;
    p.vy = (up ? -(3 + fxRandom() * 8) : fxRandom() * 3 - 1) * power;
    p.life = 0.4 + fxRandom() * 0.4;
    p.max = 0.9;
    p.size = (2.5 + fxRandom() * 1.6) * power * sizeScale;
    p.col = idx == null ? "#fff" : (themeState.COL[idx] || themeState.COL[7]).base;
    st.particles.push(p);
  }
}

/** Puts a piece of type `t` at the spawn position of a station. */
export function stEnter(st, t) {
  st.piece = {
    type: t,
    rot: 0,
    x: spawnXFor(t),
    y: 0,
    cells: PIECES[t].cells[0],
    lockT: 0,
    lockResets: 0,
    lastRotate: null,
    softSounded: false,
  };
  st.gravT = 0;
  st.lastSpin = null;
  st.fx.tx = 0;
  if (stCollide(st, st.piece.cells, st.piece.x, st.piece.y)) {
    st.piece = null;
    stTopOut(st);
    return;
  }
}

/** Brings in the next piece from the stream. */
export function stPull(st, allowHold) {
  const t = consumeIdx(st.idx);
  refreshQueuesAll();
  stEnter(st, t);
  st.holdUsed = !allowHold;
  drawStHold(st);
  drawStNexts(st);
  if (versusLobbyState.vsActive) onSpawnIdx(st.idx);
}

/** Swaps the falling piece with the held one, once per piece. */
export function stHold(st) {
  if (!st.piece || game.state !== "playing") return;
  if (st.holdUsed) return;
  SFX.hold();
  st.holdUsed = true;
  const t = st.piece.type;
  if (st.hold === null) {
    st.hold = t;
    const nt = consumeIdx(st.idx);
    refreshQueuesAll();
    stEnter(st, nt);
  } else {
    const h = st.hold;
    st.hold = t;
    stEnter(st, h);
  }
  drawStHold(st);
  drawStNexts(st);
}

function stAfterAction(st) {
  const p = st.piece;
  if (!p) return;
  p.lockResets++;
  if (p.lockResets >= MAX_RESETS) return;
  if (!stCollide(st, p.cells, p.x, p.y + 1)) return;
  p.lockT = 0;
}

/** Moves a station’s piece one column; returns false when it cannot. */
export function stMove(st, d) {
  if (!st.piece || game.state !== "playing") return false;
  const p = st.piece;
  if (stCollide(st, p.cells, p.x + d, p.y)) {
    let minX = 99,
      maxX = -99;
    for (const q of p.cells) {
      const X = p.x + q[0];
      if (X < minX) minX = X;
      if (X > maxX) maxX = X;
    }
    if (d < 0 && minX <= 0) st.fx.tx = -LEAN;
    else if (d > 0 && maxX >= configState.COLS - 1) st.fx.tx = LEAN;
    else st.fx.tx = 0;
    return false;
  }
  p.x += d;
  p.lastRotate = null;
  st.lastSpin = null;
  st.fx.tx = 0;
  SFX.move();
  stAfterAction(st);
  return true;
}

function stDetectSpin(st) {
  return detectSpinOn(st.board, st.piece);
}

/** Rotates a station’s piece with wall kicks; returns false when it cannot. */
export function stRotate(st, kind) {
  const p = st.piece;
  if (!p || p.type === 3 || game.state !== "playing") return false;
  const r = tryRotateOn(st.board, dims, p, kind);
  if (!r) return false;
  p.x = r.x;
  p.y = r.y;
  p.rot = r.rot;
  p.cells = r.cells;
  p.lastRotate = { kick: r.kick, dir: r.dir };
  SFX.rotate();
  const sp = stDetectSpin(st);
  st.lastSpin = sp;
  if (sp) {
    SFX.spinMove();
    stFxSpin(st, p.lastRotate.dir);
  }
  stAfterAction(st);
  return true;
}

/** Drops a station’s piece to the floor, scoring 2 per row. */
export function stHardDrop(st) {
  const p = st.piece;
  if (!p || game.state !== "playing") return;
  let gy = p.y;
  while (!stCollide(st, p.cells, p.x, gy + 1)) gy++;
  const dist = gy - p.y;
  st.score += dist * 2;
  p.y = gy;
  if (dist > 0) {
    p.lastRotate = null;
    st.lastSpin = null;
  }
  markDropTrail(st.board, p.cells, p.x, gy, dist, p.type);
  SFX.slam();
  stFxKick(st, 0, DROPV, 0);
  if (
    st.idx === 0 &&
    onlineSessionState.isOnlineGame !== undefined &&
    onlineSessionState.isOnlineGame
  ) {
    onlineSyncState._myFxSeq++;
    onlineSyncState._myLastFx = { k: "d", seq: onlineSyncState._myFxSeq };
  }
  stLock(st, true);
}

/** Soft drops one row, scoring 1. */
export function stSoftStep(st) {
  const p = st.piece;
  if (!p) return;
  if (!stCollide(st, p.cells, p.x, p.y + 1)) {
    p.y++;
    st.score++;
    st.gravT = 0;
    p.lastRotate = null;
    st.lastSpin = null;
    if (stCollide(st, p.cells, p.x, p.y + 1) && !p.softSounded) {
      p.softSounded = true;
      SFX.soft();
    }
  }
}

/** Soft drops to the floor at once, without locking. */
export function stSoftInstant(st) {
  const p = st.piece;
  if (!p) return;
  let gy = p.y;
  while (!stCollide(st, p.cells, p.x, gy + 1)) gy++;
  if (gy > p.y) {
    st.score += gy - p.y;
    p.y = gy;
    p.lastRotate = null;
    st.lastSpin = null;
    st.gravT = 0;
    p.softSounded = true;
    SFX.soft();
  }
}

/** Starts holding left or right and moves once. */
export function stPressDir(st, d) {
  if (d < 0) st.in.left = true;
  else st.in.right = true;
  st.in.dir = d;
  st.in.dasT = 0;
  st.in.arrT = 0;
  if (game.state === "playing") stMove(st, d);
}

/** Stops holding a direction and falls back to the other if it is still held. */
export function stReleaseDir(st, d) {
  if (d < 0) st.in.left = false;
  else st.in.right = false;
  if (st.in.dir === d) {
    if (d < 0 && st.in.right) {
      st.in.dir = 1;
      st.in.dasT = 0;
      st.in.arrT = 0;
      if (game.state === "playing") stMove(st, 1);
    } else if (d > 0 && st.in.left) {
      st.in.dir = -1;
      st.in.dasT = 0;
      st.in.arrT = 0;
      if (game.state === "playing") stMove(st, -1);
    } else {
      st.in.dir = 0;
      st.fx.tx = 0;
    }
  }
}

function stHandleDas(st, dt) {
  const d = st.in.dir;
  if (!d) return;
  if (!(d < 0 ? st.in.left : st.in.right)) {
    st.in.dir = 0;
    return;
  }
  st.in.dasT += dt;
  if (st.in.dasT < configState.DAS) return;
  if (configState.ARR === 0) {
    while (stMove(st, d)) {}
  } else {
    st.in.arrT += dt;
    while (st.in.arrT >= configState.ARR) {
      st.in.arrT -= configState.ARR;
      if (!stMove(st, d)) {
        st.in.arrT = 0;
        break;
      }
    }
  }
}

/** Advances a human station by `dt` milliseconds. */
export function stHumanStep(st, dt) {
  if (!st || !st.alive) return;
  if (st.queue.length < 5 && MP.ptrs && typeof MP.ptrs[st.idx] === "number") {
    ensureStream(MP.ptrs[st.idx] + 6);
    st.queue = versusLobbyState.sharedStream.slice(MP.ptrs[st.idx], MP.ptrs[st.idx] + 5);
  }
  if (!st.piece) {
    stPull(st, true);
    return;
  }
  const p = st.piece;
  if (!stCollide(st, p.cells, p.x, p.y + 1)) p.softSounded = false;
  stHandleDas(st, dt);
  const sdf = softMs();
  let guard = 0;
  if (st.in.down) {
    if (sdf === 0) {
      if (!stCollide(st, p.cells, p.x, p.y + 1)) stSoftInstant(st);
    } else {
      st.gravT += dt;
      while (st.gravT >= sdf && guard++ < 240) {
        st.gravT -= sdf;
        if (!stCollide(st, p.cells, p.x, p.y + 1)) {
          p.y++;
          st.score++;
          p.lastRotate = null;
          st.lastSpin = null;
        } else {
          st.gravT = 0;
          break;
        }
      }
      if (stCollide(st, p.cells, p.x, p.y + 1) && !p.softSounded) {
        p.softSounded = true;
        SFX.soft();
      }
    }
  } else {
    if (!isFinite(st.gravMs)) st.gravT = 0;
    else {
      st.gravT += dt;
      while (st.gravT >= st.gravMs && guard++ < 80) {
        st.gravT -= st.gravMs;
        if (!stCollide(st, p.cells, p.x, p.y + 1)) {
          p.y++;
          p.lastRotate = null;
          st.lastSpin = null;
        } else {
          st.gravT = 0;
          break;
        }
      }
    }
  }
  if (stCollide(st, p.cells, p.x, p.y + 1)) {
    if (p.lockResets >= MAX_RESETS) stLock(st, false);
    else {
      p.lockT += dt;
      if (p.lockT >= LOCK_MS) stLock(st, false);
    }
  } else p.lockT = 0;
}

function stLock(st, fromHardDrop) {
  swipeCancelSoft(st);
  const p = st.piece;
  if (!p) return;
  const spinInfo = st.lastSpin || null;
  st.piece = null;
  st.lastSpin = null;
  let allHidden = true;
  const placed = [];
  let _dupLock = true;
  for (const q of p.cells) {
    const X = p.x + q[0],
      Y = p.y + q[1];
    if (!(
      Y >= 0 &&
      Y < st.board.length &&
      X >= 0 &&
      X < configState.COLS &&
      st.board[Y][X] === p.type + 1
    )) {
      _dupLock = false;
      break;
    }
  }
  if (_dupLock) {
    st.piece = null;
    stPull(st, true);
    stCheckDanger(st);
    return;
  }
  for (const q of p.cells) {
    const X = p.x + q[0],
      Y = p.y + q[1];
    if (Y >= 0) st.board[Y][X] = p.type + 1;
    if (Y >= HID) allHidden = false;
    placed.push([X, Y]);
  }
  st.pieces++;
  const heavy = fromHardDrop || !!spinInfo;
  if (
    st.idx === 0 &&
    onlineSessionState.isOnlineGame !== undefined &&
    onlineSessionState.isOnlineGame
  ) {
    onlineSyncState._myFxSeq++;
    onlineSyncState._myLastFx = {
      k: "l",
      seq: onlineSyncState._myFxSeq,
      h: heavy ? 1 : 0,
      s: spinInfo ? (spinInfo.mini ? 1 : 2) : 0,
      d: p.lastRotate ? p.lastRotate.dir : 1,
      c: placed,
    };
  }
  for (const pl of placed) {
    if (pl[1] >= HID) stBurstAt(st, pl[0], pl[1], p.type, heavy ? 4 : 2, true, heavy ? 1.35 : 0.9);
  }
  if (allHidden) {
    stTopOut(st);
    return;
  }
  const rows = findFullRows(st.board);
  const willPC = pcAfterClear(st.board, rows);
  for (const r of rows) {
    for (let x = 0; x < configState.COLS; x++)
      stBurstAt(st, x, r, st.board[r][x] - 1, 4, true, 1.5);
  }
  spliceRows(st.board, rows);
  const _ls2 = calcLockScore(rows.length, spinInfo, st.level, st.combo, st.b2b, willPC);
  const difficult = _ls2.difficult;
  const _ll2 = calcLockLabel(rows.length, spinInfo, p.type);
  st.combo = _ls2.nc;
  st.maxCombo = Math.max(st.maxCombo, st.combo);
  st.b2b = _ls2.nb;
  st.score += _ls2.pts;
  st.lines += rows.length;
  const pts = _ls2.pts;
  const comboPts = _ls2.comboPts;
  const nl = levelForLines("vsbot", st.lines);
  if (nl > st.level) st.level = nl;
  if (rows.length) stFxKick(st, 0, CLEARV0 + CLEARV_PER * rows.length, 0);
  const label = _ll2.label,
    cls = _ll2.cls,
    labelCol = _ll2.labelCol;
  if (spinInfo) {
    if (rows.length) {
      if (!willPC) SFX.spinClear();
    } else SFX.spinMove();
  } else if (rows.length === 4) {
    if (!willPC) SFX.tetris();
  } else if (rows.length) {
    if (!willPC) SFX.chime();
  } else if (!fromHardDrop) SFX.lock();
  pulseBoard(st.cvEl, rows.length, !!spinInfo, rows.length > 0 && !!willPC, st.combo);
  if (rows.length && st.combo >= 1) SFX.combo(st.combo);
  if (willPC && rows.length) {
    SFX.pc();
    stBanner(st, tPlain("banner.perfectClear"), "#ffd23f", null);
  }
  if (label) {
    let sub = "";
    if (!vsGarbageMode()) {
      sub = actionSubText(
        pts,
        difficult && st.b2b >= 2 ? st.b2b : null,
        comboPts ? st.combo : null,
      );
    }
    showStAction(st, label, sub, cls, labelCol);
  }
  if (vsGarbageMode()) {
    const atk = Math.floor(calcAttack(rows.length, spinInfo, willPC, st.b2b, st.combo) * vsMult());
    if (atk > 0) sendAttack(st.idx, atk);
  }
  stUpdateChips(st);
  if (vsGarbageMode() && !rows.length) {
    if (insertActiveIdx(st.idx)) {
      if (!st.alive) return;
    }
  }
  if (!st.alive) return;
  stPull(st, true);
  stCheckDanger(st);
}

/** Whether cells would collide on the bot’s board. */
export function botCollide(cells, x, y) {
  return collideOn(versusLobbyState.bot.board, cells, x, y);
}

/** How long, in milliseconds, a bot’s spin is shown. */
export const SPIN_SHOW_MS = 140;

/** The soft drop speed for a bot of skill `sk` (0 to 1); instant in the wide submode. */
export function botSdfFor(sk) {
  if (versusLobbyState.vs.submode === "wide") return Infinity;
  const idx = Math.min(6, Math.round(sk * 6));
  return SDF_OPTS[idx];
}
