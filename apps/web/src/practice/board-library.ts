/** The saved boards of practice mode: the list, its file import and export, how boards are drawn, and the board view editor. */

// @ts-nocheck
import { PIECES } from "@tetrizz/core";
import { escapeHtml } from "../core/escape";
import { onLocaleChange, t, tPlain } from "../i18n";
import { log } from "../core/logger";
import { HID, clamp, configState } from "../core/config";
import { themeState } from "../render/theme";
import { game } from "../game/state";
import {
  $,
  clampPractice,
  computeFlatComponents,
  makeComponent,
  paintFlatComponent,
  savePractice,
} from "../ui/layout";
import { drawCell, drawFlatComps } from "../render/render";
import { showEditNote } from "../ui/settings";
import { askConfirm } from "../ui/confirm";
import { toast } from "../ui/toast";
import { boardBagText } from "./practice";
import { bvqMount } from "./capture";
import { refreshPractice } from "./snapshot";
import { FACT_SEPARATOR, boardCategory, boardName, boardNote } from "./board-labels";
import { isPresetBoard } from "./presets";
import { versusLobbyState } from "../versus/lobby";
import { ensureStream } from "../versus/garbage";

/** State of the board view editor: the open board, paint tool, undo stacks and queue being edited. */
export const boardLibraryState = {
  bvIdx: -1,
  bvCell: 16,
  bvPaintVal: 8,
  bvDown: false,
  bvDirty: false,
  bvTool: "paint",
  bvHist: [],
  bvRedo2: [],
  bvSeq: { q: [], rem: [], h: -1 },
  bvqTgt: "q",
  bvDraft: null,
};

/** Sets the practice field size to that of a board, within the allowed range. */
export function syncPracticeToBoard(b) {
  if (!b || !b.cols || !b.vis) return;
  const w = clamp(Math.round(b.cols), 4, 20),
    h = clamp(Math.round(b.vis), 4, 40);
  if (configState.practice.width !== w || configState.practice.height !== h) {
    configState.practice.width = w;
    configState.practice.height = h;
    clampPractice();
    savePractice();
    try {
      refreshPractice();
    } catch (_) {
      log.debug("practice/board-library.syncPracticeToBoard", _);
    }
  }
}

function moveBoard(i, d) {
  const L = configState.practice.boards,
    j = i + d;
  if (!Array.isArray(L) || j < 0 || j >= L.length) return;
  const t = L[i];
  L[i] = L[j];
  L[j] = t;
  if (configState.practice.boardSel === i) configState.practice.boardSel = j;
  else if (configState.practice.boardSel === j) configState.practice.boardSel = i;
  savePractice();
  renderBoardList();
}

/** Downloads all saved boards as one file. Presets are left out. */
export function exportBoardsFile() {
  const list = (configState.practice.boards || []).filter((b) => b && b.grid && !isPresetBoard(b));
  if (!list.length) {
    showEditNote(tPlain("library.noExport"), "list");
    return;
  }
  const data = {
    app: "TetriZZ",
    type: "boards",
    v: 1,
    boards: list.map((b) => ({
      name: b.name,
      cols: b.cols,
      vis: b.vis,
      rows: b.grid.map((r) => r.join("")),
      seq: b.seq || null,
      note: b.note || "",
    })),
  };
  const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
  const url = URL.createObjectURL(blob),
    a = document.createElement("a"),
    d = new Date();
  a.href = url;
  a.download =
    "tetrizz-boards-" +
    d.getFullYear() +
    "-" +
    String(d.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(d.getDate()).padStart(2, "0") +
    ".json";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 1500);
  showEditNote(tPlain("library.exported", { n: list.length }), "list");
}

/** Adds the boards of an exported file to the list, showing a note if the text cannot be used. */
export function importBoardsText(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (_) {
    showEditNote(tPlain("library.notJson"), "list");
    return;
  }
  const arr = Array.isArray(data) ? data : data && Array.isArray(data.boards) ? data.boards : null;
  if (!arr) {
    showEditNote(tPlain("library.noBoardsInFile"), "list");
    return;
  }
  migrateBoards();
  let added = 0,
    skipped = 0;
  const clean = (a) =>
    Array.isArray(a)
      ? a
          .map((v) => Math.round(+v))
          .filter((t) => t >= 0 && t < 7)
          .slice(0, 14)
      : [];
  for (const b of arr.slice(0, 200)) {
    if (!b || typeof b !== "object") {
      skipped++;
      continue;
    }
    const cols = Math.round(+b.cols),
      vis = Math.round(+b.vis);
    if (
      !(cols >= 2 && cols <= 40 && vis >= 2 && vis <= 60) ||
      !Array.isArray(b.rows) ||
      b.rows.length !== vis
    ) {
      skipped++;
      continue;
    }
    const grid = [];
    let ok = true;
    for (const r of b.rows) {
      const s = String(r);
      if (s.length !== cols || /[^0-8]/.test(s)) {
        ok = false;
        break;
      }
      grid.push(s.split("").map(Number));
    }
    if (!ok) {
      skipped++;
      continue;
    }
    const name = String(b.name || tPlain("library.importedName")).slice(0, 18),
      sig = JSON.stringify(grid);
    if (
      configState.practice.boards.some((x) => x.name === name && JSON.stringify(x.grid) === sig)
    ) {
      skipped++;
      continue;
    }
    addBoardEntry(grid, cols, vis, false);
    const ent = configState.practice.boards[configState.practice.boards.length - 1];
    ent.name = name;
    if (b.note) ent.note = String(b.note).slice(0, 90);
    const sq = b.seq;
    if (sq && typeof sq === "object") {
      const q = clean(sq.q),
        rem = clean(sq.rem),
        h = typeof sq.h === "number" && sq.h >= 0 && sq.h < 7 ? Math.round(sq.h) : null;
      if (q.length || rem.length || h !== null) ent.seq = { q: q, rem: rem, h: h };
    }
    added++;
  }
  savePractice();
  renderBoardList();
  showEditNote(
    tPlain(skipped ? "library.importedSkipped" : "library.imported", {
      n: added,
      skipped: String(skipped),
    }),
    "list",
  );
}

/** Saves the board of the running practice game to the library. */
export function saveCurrentPracticeBoard() {
  if (configState.mode !== "practice" || !game.board) return;
  const cols = configState.COLS,
    vis = configState.VIS,
    grid = [];
  let blocks = 0;
  for (let y = 0; y < vis; y++) {
    const row = [];
    for (let x = 0; x < cols; x++) {
      const v = (game.board[HID + y] && game.board[HID + y][x]) || 0;
      row.push(v);
      if (v) blocks++;
    }
    grid.push(row);
  }
  const q = [];
  if (game.piece && typeof game.piece.type === "number") q.push(game.piece.type);
  try {
    ensureStream(versusLobbyState.playerPtr + 6);
  } catch (_) {
    log.debug("practice/board-library.saveCurrentPracticeBoard", _);
  }
  for (const t of versusLobbyState.sharedStream.slice(
    versusLobbyState.playerPtr,
    versusLobbyState.playerPtr + 5,
  ))
    q.push(t);
  addBoardEntry(grid, cols, vis, false);
  const ent = configState.practice.boards[configState.practice.boards.length - 1];
  if (ent) {
    ent.name = tPlain("library.practiceName", { n: String(configState.practice.boards.length) });
    ent.note = tPlain("library.practiceNote");
    ent.seq = {
      q: q,
      rem: [],
      h: typeof game.hold === "number" && game.hold >= 0 ? game.hold : null,
    };
  }
  savePractice();
  renderBoardList();
  toast(tPlain(blocks ? "library.savedToast" : "library.savedEmptyToast"));
}

/** Draws a board grid in the chosen block shape. */
export function drawStyledGrid(c, grid, cols, vis, cs, ox, oy) {
  ox = ox || 0;
  oy = oy || 0;
  if (configState.blockShape === "flat") {
    const oc = configState.COLS,
      or = configState.ROWS;
    let comps = [];
    configState.COLS = cols;
    configState.ROWS = vis;
    try {
      comps = computeFlatComponents(grid);
    } catch (_) {
      log.debug("practice/board-library.drawStyledGrid", _);
    } finally {
      configState.COLS = oc;
      configState.ROWS = or;
    }
    c.save();
    c.translate(ox, oy);
    drawFlatComps(c, comps, cs);
    c.restore();
    return;
  }
  for (let y = 0; y < vis; y++) {
    const row = grid[y];
    if (!row) continue;
    for (let x = 0; x < cols; x++) {
      const v = row[x];
      if (v) drawCell(c, ox + x * cs, oy + y * cs, cs, v - 1, false);
    }
  }
}

/** Draws the cells of one piece in the chosen block shape. */
export function pieceAt(c, cells, t, ox, oy, cs, x0, y0) {
  if (configState.blockShape === "flat") {
    const comp = makeComponent(cells, t + 1);
    c.save();
    c.translate(ox - comp.x0 * cs, oy - comp.y0 * cs);
    c.scale(cs, cs);
    paintFlatComponent(c, comp, themeState.COL[t] || themeState.COL[0]);
    c.restore();
  } else
    cells.forEach(([a, b]) => drawCell(c, ox + (a - x0) * cs, oy + (b - y0) * cs, cs, t, false));
}

/** Makes the small picture of a board shown in the list. */
export function boardThumb(grid, cols, vis) {
  const stdCols = Math.max(10, cols),
    stdVis = Math.max(20, vis);
  const c = document.createElement("canvas");
  c.width = 80;
  c.height = 160;
  const x = c.getContext("2d");
  x.fillStyle = "#05070c";
  x.fillRect(0, 0, 80, 160);
  const cell = Math.min(80 / stdCols, 160 / stdVis);
  const ox = (80 - cols * cell) / 2,
    oy = 160 - vis * cell;
  drawStyledGrid(x, grid, cols, vis, cell, ox, oy);
  try {
    return c.toDataURL();
  } catch (_) {
    return "";
  }
}

/** The board practice starts from: a saved one, the temporary one from a replay, or null. */
export function selectedBoard() {
  if (configState.practice.boardSel === -2) return configState.practice.tempBoard || null;
  if (!Array.isArray(configState.practice.boards)) return null;
  if (typeof configState.practice.boardSel !== "number" || configState.practice.boardSel < 0)
    return null;
  return configState.practice.boards[configState.practice.boardSel] || null;
}

/** Moves a start board stored by an older version into the saved list. */
export function migrateBoards() {
  if (configState.practice.startBoard) {
    try {
      if (!Array.isArray(configState.practice.boards)) configState.practice.boards = [];
      if (!configState.practice.boards.length) {
        configState.practice.boards.push({
          name: tPlain("library.defaultName", { n: "1" }),
          cols: configState.practice.startBoard.cols,
          vis: configState.practice.startBoard.vis,
          grid: configState.practice.startBoard.grid.map((r) => r.slice()),
          thumb: boardThumb(
            configState.practice.startBoard.grid,
            configState.practice.startBoard.cols,
            configState.practice.startBoard.vis,
          ),
        });
        configState.practice.boardSel = 0;
      }
      configState.practice.startBoard = null;
      savePractice();
    } catch (_) {
      log.debug("practice/board-library.migrateBoards", _);
    }
  }
  if (!Array.isArray(configState.practice.boards)) configState.practice.boards = [];
  if (typeof configState.practice.boardSel !== "number") configState.practice.boardSel = -1;
}

/** Appends a board to the saved list under a default name, selecting it if asked. */
export function addBoardEntry(grid, cols, vis, select) {
  migrateBoards();
  const entry = {
    name: tPlain("library.defaultName", { n: String(configState.practice.boards.length + 1) }),
    cols: cols,
    vis: vis,
    grid: grid.map((r) => r.slice()),
    thumb: boardThumb(grid, cols, vis),
    fixedSize: true,
  };
  configState.practice.boards.push(entry);
  while (configState.practice.boards.length > 100) configState.practice.boards.shift();
  if (select) {
    configState.practice.boardSel = configState.practice.boards.length - 1;
    syncPracticeToBoard(configState.practice.boards[configState.practice.boardSel]);
  }
  configState.practice.startExtras = null;
  savePractice();
  renderBoardList();
}

/** True once the saved list has been drawn, so a language change draws it again only then. */
let boardListDrawn = false;

/** A tooltip written into a template string. */
const tip = (key) => escapeHtml(tPlain(key));

/** Redraws the list of saved boards. */
export function renderBoardList() {
  const el = $("capBoardList");
  if (!el) return;
  boardListDrawn = true;
  migrateBoards();
  const list = configState.practice.boards;
  const selNone = $("capSelNoneBtn");
  if (selNone) selNone.style.display = list.length ? "" : "none";
  const note = $("capListNote");
  if (note)
    note.textContent =
      configState.practice.boardSel === -2
        ? tPlain("library.noteReplay")
        : list.length
          ? tPlain(configState.practice.boardSel >= 0 ? "library.noteSelected" : "library.noteNone")
          : "";
  if (!list.length) {
    el.innerHTML = '<div class="cbl-empty">' + t("library.empty") + "</div>";
    return;
  }
  el.innerHTML = list
    .map((b, i) => {
      const blocks = b.grid ? b.grid.reduce((s, r) => s + r.filter((v) => v).length, 0) : 0;
      const facts = [];
      if (isPresetBoard(b)) {
        facts.push(tPlain("library.presetTag"));
        const category = boardCategory(b);
        if (category) facts.push(category);
      }
      if (b.cols !== 10 || b.vis !== 20) facts.push(b.cols + "×" + b.vis);
      facts.push(tPlain("library.blocks", { n: String(blocks) }));
      if (b.seq) facts.push(boardBagText(b));
      const note = boardNote(b);
      return (
        '<div class="cbl-item' +
        (i === configState.practice.boardSel ? " sel" : "") +
        '" data-bi="' +
        i +
        '">' +
        '<div class="cbl-mv"><button class="cbl-mvb" data-bact="up" title="' +
        tip("library.moveUp") +
        '" type="button"' +
        (i === 0 ? " disabled" : "") +
        '>▲</button><div class="cbl-grip" title="' +
        tip("library.dragReorder") +
        '"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><circle cx="9" cy="6" r="1.8"/><circle cx="15" cy="6" r="1.8"/><circle cx="9" cy="12" r="1.8"/><circle cx="15" cy="12" r="1.8"/><circle cx="9" cy="18" r="1.8"/><circle cx="15" cy="18" r="1.8"/></svg></div><button class="cbl-mvb" data-bact="down" title="' +
        tip("library.moveDown") +
        '" type="button"' +
        (i === list.length - 1 ? " disabled" : "") +
        ">▼</button></div>" +
        '<img alt="" src="' +
        (b.thumb || "") +
        '">' +
        '<div class="cbl-info"><span class="cbl-name">' +
        escapeHtml(boardName(b)) +
        '</span><span class="cbl-meta">' +
        escapeHtml(facts.join(FACT_SEPARATOR)) +
        "</span>" +
        (note ? '<span class="cbl-meta cbl-note">' + escapeHtml(note) + "</span>" : "") +
        "</div>" +
        '<button class="cbl-ic" data-bact="view" title="' +
        tip("library.viewEdit") +
        '" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg></button>' +
        '<button class="cbl-ic" data-bact="name" title="' +
        tip("library.rename") +
        '" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg></button>' +
        '<button class="cbl-ic del" data-bact="del" title="' +
        tip("library.deleteTip") +
        '" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg></button>' +
        "</div>"
      );
    })
    .join("");
}

/** Moves a board one place up or down with a swap animation. */
export function animMove(i, d) {
  const l = $("capBoardList"),
    A = l && l.children[i],
    B = l && l.children[i + d];
  if (!A || !B) {
    moveBoard(i, d);
    return;
  }
  const dist = B.getBoundingClientRect().top - A.getBoundingClientRect().top;
  A.style.zIndex = 2;
  [A, B].forEach((x) => (x.style.transition = "transform .2s ease"));
  A.style.transform = "translateY(" + dist + "px)";
  B.style.transform = "translateY(" + -dist + "px)";
  setTimeout(() => moveBoard(i, d), 210);
}

/** Moves a board to a dragged position, keeping the same board selected. */
export function dragMoveBoard(from, to) {
  const b = configState.practice.boards.splice(from, 1)[0];
  configState.practice.boards.splice(to, 0, b);
  const sel = configState.practice.boardSel;
  if (sel === from) configState.practice.boardSel = to;
  else if (sel >= 0) {
    if (from < sel && to >= sel) configState.practice.boardSel--;
    else if (from > sel && to <= sel) configState.practice.boardSel++;
  }
  savePractice();
  renderBoardList();
}

/** Asks for a new name for a board. */
export function renameBoard(i) {
  const b = configState.practice.boards && configState.practice.boards[i];
  if (!b) return;
  const shown = boardName(b);
  askConfirm(
    t("library.renamePrompt") +
      '<br><input id="boardNameInput" aria-label="' +
      tip("library.boardNameLabel") +
      '" type="text" maxlength="18" class="tp-name" style="margin-top:10px;width:100%" value="' +
      escapeHtml(shown) +
      '">',
    tPlain("view.save"),
    () => {
      const inp = $("boardNameInput");
      const typed = inp ? inp.value.trim() : "";
      if (!typed || typed === shown) return;
      b.name = typed.toUpperCase().slice(0, 18);
      savePractice();
      renderBoardList();
    },
  );
}

/** Deletes a board after a confirmation. */
export function deleteBoard(i) {
  const b = configState.practice.boards && configState.practice.boards[i];
  if (!b) return;
  askConfirm(t("library.deleteConfirm", { name: boardName(b) }), tPlain("common.delete"), () => {
    configState.practice.boards.splice(i, 1);
    if (configState.practice.boardSel === i) configState.practice.boardSel = -1;
    else if (configState.practice.boardSel > i) configState.practice.boardSel--;
    savePractice();
    renderBoardList();
  });
}

function bvPad(b) {
  if (b && b.grid && !b.fixedSize && b.cols === 10 && b.vis < 20) {
    while (b.grid.length < 20) b.grid.unshift(new Array(10).fill(0));
    b.vis = 20;
    b.thumb = boardThumb(b.grid, b.cols, b.vis);
    savePractice();
  }
}

function bvqChip(t, cls, attr) {
  return (
    '<button type="button" class="bvq-chip ' +
    cls +
    '" ' +
    attr +
    ' style="background:' +
    PIECES[t].c +
    '">' +
    PIECES[t].n +
    "</button>"
  );
}

/** Redraws the hold and next queue editor. */
export function bvqRender() {
  const hold = $("bvqHold"),
    nx = $("bvqNext"),
    th = $("bvqThen"),
    pal = $("bvqPal");
  if (!hold) return;
  let h =
    '<button type="button" class="bvq-chip none' +
    (boardLibraryState.bvSeq.h < 0 ? " sel" : "") +
    '" data-bvh="-1">—</button>';
  for (let t = 0; t < 7; t++)
    h += bvqChip(t, boardLibraryState.bvSeq.h === t ? "sel" : "", 'data-bvh="' + t + '"');
  hold.innerHTML = h;
  nx.innerHTML = boardLibraryState.bvSeq.rem.length
    ? boardLibraryState.bvSeq.rem
        .map((t, i) =>
          bvqChip(t, "", 'data-bvrm="rem:' + i + '" title="' + tip("view.removePiece") + '"'),
        )
        .join("")
    : '<span class="bvq-empty">' + t("view.leftoverNone") + "</span>";
  th.innerHTML = boardLibraryState.bvSeq.q.length
    ? boardLibraryState.bvSeq.q
        .map((t, i) =>
          bvqChip(t, "", 'data-bvrm="q:' + i + '" title="' + tip("view.removePiece") + '"'),
        )
        .join("")
    : '<span class="bvq-empty">' + t("view.queueEmpty") + "</span>";
  pal.innerHTML = [0, 1, 2, 3, 4, 5, 6]
    .map((t) => bvqChip(t, "pal", 'data-bvadd="' + t + '"'))
    .join("");
  const a = $("bvqTgtQ"),
    r = $("bvqTgtR");
  if (a) a.classList.toggle("active", boardLibraryState.bvqTgt === "q");
  if (r) r.classList.toggle("active", boardLibraryState.bvqTgt === "rem");
}

function bvqLoad(b) {
  const sz = $("bvSize");
  if (sz) sz.textContent = tPlain("view.boardIs", { size: b.cols + "×" + b.vis });
  const s = b && b.seq;
  boardLibraryState.bvSeq = {
    q: s && Array.isArray(s.q) ? s.q.slice() : [],
    rem: s && Array.isArray(s.rem) ? s.rem.slice() : [],
    h: s && typeof s.h === "number" ? s.h : -1,
  };
  boardLibraryState.bvqTgt = "q";
  bvqRender();
}

/** Writes the edited hold and queue onto a board. */
export function bvqCommit(b) {
  if (
    boardLibraryState.bvSeq.q.length ||
    boardLibraryState.bvSeq.rem.length ||
    boardLibraryState.bvSeq.h >= 0
  )
    b.seq = {
      q: boardLibraryState.bvSeq.q.slice(),
      rem: boardLibraryState.bvSeq.rem.slice(),
      h: boardLibraryState.bvSeq.h >= 0 ? boardLibraryState.bvSeq.h : null,
    };
  else delete b.seq;
}

function bvSnap() {
  const b = configState.practice.boards && configState.practice.boards[boardLibraryState.bvIdx];
  return b && b.grid ? b.grid.map((r) => r.slice()) : null;
}

function bvUpdateBtns() {
  const u = $("bvUndoBtn"),
    r = $("bvRedoBtn"),
    p = $("bvPaintBtn"),
    e = $("bvEraseBtn");
  if (u) u.disabled = !boardLibraryState.bvHist.length;
  if (r) r.disabled = !boardLibraryState.bvRedo2.length;
  if (p) p.classList.toggle("active", boardLibraryState.bvTool === "paint");
  if (e) e.classList.toggle("active", boardLibraryState.bvTool === "erase");
}

function bvPush() {
  const s = bvSnap();
  if (!s) return;
  boardLibraryState.bvHist.push(s);
  if (boardLibraryState.bvHist.length > 80) boardLibraryState.bvHist.shift();
  boardLibraryState.bvRedo2.length = 0;
  bvUpdateBtns();
}

/** Undoes the last edit in the board view. */
export function bvUndo() {
  if (!boardLibraryState.bvHist.length) return;
  const cur = bvSnap();
  if (cur) boardLibraryState.bvRedo2.push(cur);
  const s = boardLibraryState.bvHist.pop();
  const b = configState.practice.boards && configState.practice.boards[boardLibraryState.bvIdx];
  if (b && s) {
    b.grid = s;
    b.thumb = boardThumb(s, b.cols, b.vis);
  }
  bvDraw();
  bvUpdateBtns();
}

/** Redoes the last undone edit in the board view. */
export function bvRedo() {
  if (!boardLibraryState.bvRedo2.length) return;
  const cur = bvSnap();
  if (cur) boardLibraryState.bvHist.push(cur);
  const s = boardLibraryState.bvRedo2.pop();
  const b = configState.practice.boards && configState.practice.boards[boardLibraryState.bvIdx];
  if (b && s) {
    b.grid = s;
    b.thumb = boardThumb(s, b.cols, b.vis);
  }
  bvDraw();
  bvUpdateBtns();
}

/** Mirrors the open board left to right. */
export function bvMirror() {
  const b = configState.practice.boards && configState.practice.boards[boardLibraryState.bvIdx];
  if (!b || !b.grid) return;
  bvPush();
  for (const row of b.grid) row.reverse();
  boardLibraryState.bvDirty = true;
  bvDraw();
}

/** Chooses paint or erase in the board view. */
export function bvSetTool(t) {
  boardLibraryState.bvTool = t;
  bvUpdateBtns();
}

/** Opens a saved board in the board view. */
export function bvOpen(i) {
  bvqMount("bv");
  const b = configState.practice.boards && configState.practice.boards[i];
  if (!b) return;
  bvPad(b);
  boardLibraryState.bvIdx = i;
  boardLibraryState.bvHist = [];
  boardLibraryState.bvRedo2 = [];
  boardLibraryState.bvTool = "paint";
  boardLibraryState.bvDown = false;
  boardLibraryState.bvDirty = false;
  const ov = $("ovBoardView");
  if (!ov) return;
  ov.classList.remove("hidden");
  ov.removeAttribute("inert");
  const title = $("bvTitle");
  if (title) title.textContent = boardName(b);
  const bn = $("bvName");
  if (bn) bn.value = boardName(b);
  bvqLoad(b);
  bvDraw();
  bvUpdateBtns();
}

/** Saves the edits of the open board. */
export function bvSave() {
  if (boardLibraryState.bvDraft && boardLibraryState.bvDraft.i === boardLibraryState.bvIdx)
    boardLibraryState.bvDraft = null;
  if (boardLibraryState.bvIdx >= 0) {
    const b = configState.practice.boards[boardLibraryState.bvIdx];
    if (b && b.grid) {
      const bn = $("bvName");
      const typed = bn ? bn.value.trim() : "";
      if (typed && typed !== boardName(b) && typed.toUpperCase().slice(0, 18) !== b.name) {
        b.name = typed.toUpperCase().slice(0, 18);
        const title = $("bvTitle");
        if (title) title.textContent = boardName(b);
      }
      if (boardLibraryState.bvDirty) {
        b.edited = true;
        delete b.preset;
      }
      bvqCommit(b);
      b.thumb = boardThumb(b.grid, b.cols, b.vis);
      savePractice();
      renderBoardList();
      toast(tPlain("view.saved"));
    }
  }
  boardLibraryState.bvDirty = false;
}

/** Closes the board view. Unless forced, asks first when there are unsaved edits. */
export function bvClose(force) {
  if (!force && boardLibraryState.bvDirty) {
    askConfirm(
      t("view.unsavedConfirm"),
      tPlain("view.saveExit"),
      () => {
        bvSave();
        bvClose(true);
      },
      {
        cancelLabel: tPlain("view.discard"),
        onCancel: () => {
          boardLibraryState.bvDirty = false;
          bvClose(true);
        },
        stayLabel: tPlain("view.keepEditing"),
      },
    );
    return;
  }
  if (boardLibraryState.bvDraft && boardLibraryState.bvDraft.i === boardLibraryState.bvIdx) {
    const d = boardLibraryState.bvDraft;
    boardLibraryState.bvDraft = null;
    configState.practice.boards.splice(d.i, 1);
    configState.practice.boardSel = d.pv.sel;
    configState.practice.width = d.pv.w;
    configState.practice.height = d.pv.h;
    configState.practice.startExtras = d.pv.ex;
    clampPractice();
    savePractice();
    try {
      refreshPractice();
    } catch (_) {
      log.debug("practice/board-library.bvClose", _);
    }
    renderBoardList();
  }
  boardLibraryState.bvIdx = -1;
  boardLibraryState.bvHist = [];
  boardLibraryState.bvRedo2 = [];
  boardLibraryState.bvDirty = false;
  const ov = $("ovBoardView");
  if (ov) {
    ov.classList.add("hidden");
    ov.setAttribute("inert", "");
  }
}

function bvDraw() {
  const b = configState.practice.boards && configState.practice.boards[boardLibraryState.bvIdx];
  const cv = $("bvCanvas");
  if (!b || !cv) return;
  const stdCols = b.cols,
    stdVis = b.vis;
  const availW = Math.min(innerWidth * 0.92, 900),
    availH = innerHeight * 0.62;
  boardLibraryState.bvCell = Math.max(6, Math.min(availW / stdCols, availH / stdVis));
  const w = Math.round(stdCols * boardLibraryState.bvCell),
    h = Math.round(stdVis * boardLibraryState.bvCell);
  cv.style.width = w + "px";
  cv.style.height = h + "px";
  const d = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.round(w * d);
  cv.height = Math.round(h * d);
  const c = cv.getContext("2d");
  c.setTransform(d, 0, 0, d, 0, 0);
  c.fillStyle = "#05070c";
  c.fillRect(0, 0, w, h);
  c.strokeStyle = "rgba(148,170,210,.12)";
  c.lineWidth = 1;
  for (let x = 1; x < stdCols; x++) {
    c.beginPath();
    c.moveTo(x * boardLibraryState.bvCell + 0.5, 0);
    c.lineTo(x * boardLibraryState.bvCell + 0.5, h);
    c.stroke();
  }
  for (let y = 1; y < stdVis; y++) {
    c.beginPath();
    c.moveTo(0, y * boardLibraryState.bvCell + 0.5);
    c.lineTo(w, y * boardLibraryState.bvCell + 0.5);
    c.stroke();
  }
  drawStyledGrid(c, b.grid, b.cols, b.vis, boardLibraryState.bvCell, 0, 0);
}

function bvCellAt(e) {
  const cv = $("bvCanvas");
  const b = configState.practice.boards && configState.practice.boards[boardLibraryState.bvIdx];
  if (!cv || !b) return null;
  const r = cv.getBoundingClientRect();
  const x = Math.floor((e.clientX - r.left) / boardLibraryState.bvCell),
    y = Math.floor((e.clientY - r.top) / boardLibraryState.bvCell);
  const offsetY = 0;
  const srcY = y - offsetY;
  if (x < 0 || x >= b.cols || srcY < 0 || srcY >= b.vis) return null;
  return { x: x, y: srcY };
}

function bvApplyCell(c, val) {
  const b = configState.practice.boards && configState.practice.boards[boardLibraryState.bvIdx];
  if (!b || !b.grid) return;
  if (c.x < 0 || c.x >= b.cols || c.y < 0 || c.y >= b.vis) return;
  if (b.grid[c.y][c.x] !== val) {
    b.grid[c.y][c.x] = val;
    boardLibraryState.bvDirty = true;
  }
}

/** Starts a paint or erase stroke in the board view. */
export function bvPointerDown(e) {
  if (boardLibraryState.bvIdx < 0) return;
  const b = configState.practice.boards[boardLibraryState.bvIdx];
  if (!b) return;
  e.preventDefault();
  const c = bvCellAt(e);
  if (!c) return;
  bvPush();
  boardLibraryState.bvDown = true;
  const erase = (e.button === 2) !== (boardLibraryState.bvTool === "erase");
  boardLibraryState.bvPaintVal = erase ? 0 : 8;
  bvApplyCell(c, boardLibraryState.bvPaintVal);
  bvDraw();
  try {
    e.target.setPointerCapture(e.pointerId);
  } catch (_) {
    log.debug("practice/board-library.bvPointerDown", _);
  }
}

/** Continues the stroke in the board view. */
export function bvPointerMove(e) {
  if (!boardLibraryState.bvDown || boardLibraryState.bvIdx < 0) return;
  const b = configState.practice.boards[boardLibraryState.bvIdx];
  if (!b) return;
  e.preventDefault();
  const c = bvCellAt(e);
  if (!c) return;
  if (b.grid[c.y][c.x] !== boardLibraryState.bvPaintVal) {
    bvApplyCell(c, boardLibraryState.bvPaintVal);
    bvDraw();
  }
}

/** Ends the stroke and refreshes the board picture. */
export function bvPointerUp() {
  boardLibraryState.bvDown = false;
  const b = configState.practice.boards && configState.practice.boards[boardLibraryState.bvIdx];
  if (b && b.grid) {
    b.thumb = boardThumb(b.grid, b.cols, b.vis);
    savePractice();
  }
  bvUpdateBtns();
}

onLocaleChange(() => {
  if (boardListDrawn) renderBoardList();
});
