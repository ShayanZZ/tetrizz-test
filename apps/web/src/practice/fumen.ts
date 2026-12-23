// @ts-nocheck
import { PIECES } from "@tetrizz/core";
import { log } from "../core/logger";
import { configState } from "../core/config";
import { $, savePractice } from "../ui/layout";
import { tPlain } from "../i18n";
import { showEditNote } from "../ui/settings";
import { FACT_SEPARATOR, boardName } from "./board-labels";
import { addBoardEntry, renderBoardList, selectedBoard } from "./board-library";

/** Single-file build only: the multi-file site bundles the library. */
const FUMEN_CDN_URL = "https://cdn.jsdelivr.net/npm/tetris-fumen@1.1.3/+esm";

const fumenState = {
  FUMEN_LIB: null,
  FUMEN_LOADING: null,
};

async function fumenLib() {
  if (fumenState.FUMEN_LIB) return fumenState.FUMEN_LIB;
  if (fumenState.FUMEN_LOADING) return fumenState.FUMEN_LOADING;
  fumenState.FUMEN_LOADING = (async () => {
    let ns;
    try {
      ns = __BUNDLED_LIBS__
        ? await import("tetris-fumen")
        : await import(/* @vite-ignore */ FUMEN_CDN_URL);
    } catch (e) {
      fumenState.FUMEN_LOADING = null;
      throw new Error(
        __BUNDLED_LIBS__ ? tPlain("fumen.loadFailed") : tPlain("fumen.loadFailedOnline"),
      );
    }

    let decode = null,
      encode = null,
      Field = null;
    const pools = [ns, ns && ns.default, ns && ns.default && ns.default.default];
    for (const o of pools) {
      if (!o) continue;
      if (!decode && o.decoder && typeof o.decoder.decode === "function")
        decode = o.decoder.decode.bind(o.decoder);
      if (!encode && o.encoder && typeof o.encoder.encode === "function")
        encode = o.encoder.encode.bind(o.encoder);
      if (!decode && typeof o.decode === "function") decode = o.decode.bind(o);
      if (!encode && typeof o.encode === "function") encode = o.encode.bind(o);
      if (!Field && o.Field && typeof o.Field.create === "function") Field = o.Field;
    }
    if (!decode || !encode) {
      fumenState.FUMEN_LOADING = null;
      throw new Error(tPlain("fumen.unexpectedApi"));
    }
    fumenState.FUMEN_LIB = { encode: encode, decode: decode, Field: Field };
    fumenState.FUMEN_LOADING = null;
    return fumenState.FUMEN_LIB;
  })();
  return fumenState.FUMEN_LOADING;
}

function valToFumenChar(v) {
  if (!v) return "_";
  if (v === 8) return "X";
  return PIECES[v - 1].n;
}

function fumenCharToVal(ch) {
  if (!ch || ch === "_" || ch === " ") return 0;
  if (ch === "X" || ch === "x") return 8;
  for (let i = 0; i < 7; i++) if (PIECES[i].n === ch) return i + 1;
  return 0;
}

function fumenReadFieldGrid(field, cols, vis) {
  const grid = [];
  for (let y = 0; y < vis; y++) {
    const row = [];
    for (let x = 0; x < cols; x++) {
      let ch = "_";
      try {
        ch = field.at(x, vis - 1 - y);
      } catch (_) {
        log.debug("practice/fumen.fumenReadFieldGrid", _);
      }
      row.push(fumenCharToVal(ch));
    }
    grid.push(row);
  }
  return grid;
}

function fumenQuizComment(sq) {
  if (!sq) return "";
  const L = "IJLOSTZ";
  const qs = (sq.rem || []).concat(sq.q || []).filter((t) => t >= 0 && t < 7);
  if (!qs.length) return "";
  const hold = typeof sq.h === "number" && sq.h >= 0 && sq.h < 7 ? L[sq.h] : "";
  return (
    "#Q=[" +
    hold +
    "](" +
    L[qs[0]] +
    ")" +
    qs
      .slice(1)
      .map((t) => L[t])
      .join("")
  );
}

function fumenParseQuiz(pages) {
  const L = "IJLOSTZ";
  for (const pg of pages) {
    const c = pg && typeof pg.comment === "string" ? pg.comment : "";
    const m = c.match(/#Q=\[([TIOSZJL]?)\]\(([TIOSZJL]?)\)([TIOSZJL]*)/i);
    if (!m) continue;
    const h = m[1] ? L.indexOf(m[1].toUpperCase()) : -1;
    const q = ((m[2] || "") + (m[3] || ""))
      .toUpperCase()
      .split("")
      .map((ch) => L.indexOf(ch))
      .filter((t) => t >= 0);
    if (q.length || h >= 0) return { q: q, rem: [], h: h >= 0 ? h : null };
  }
  return null;
}

/** Writes the selected board into the fumen box as a fumen code. */
export async function fumenExport() {
  const inp = $("fumenInput");
  const sb = selectedBoard();
  if (!sb || !sb.grid) {
    showEditNote(tPlain("fumen.selectFirst"));
    return;
  }
  const cols = sb.cols || 10,
    vis = sb.vis || sb.grid.length;
  let lib;
  try {
    lib = await fumenLib();
  } catch (e) {
    showEditNote(e.message);
    return;
  }
  if (!lib.Field) {
    showEditNote(tPlain("fumen.noField"));
    return;
  }
  const ox = Math.max(0, Math.floor((10 - cols) / 2));
  let code = "",
    ok = false;
  const comment = fumenQuizComment(sb.seq);
  try {
    const f = lib.Field.create();
    for (let i = 0; i < vis; i++) {
      const y = vis - 1 - i;
      if (y > 22) continue;
      for (let x = 0; x < cols && ox + x < 10; x++) {
        const v = sb.grid[i] && sb.grid[i][x];
        if (v) f.set(ox + x, y, valToFumenChar(v));
      }
    }
    code = lib.encode([
      comment ? { field: f, comment: comment, flags: { quiz: true } } : { field: f },
    ]);
    const back = lib.decode(code),
      bf = back && back[0] && back[0].field;
    ok = !!bf;
    if (ok) {
      verify: for (let i = 0; i < vis; i++) {
        const y = vis - 1 - i;
        if (y > 22) continue;
        for (let x = 0; x < cols && ox + x < 10; x++) {
          if (fumenCharToVal(bf.at(ox + x, y)) !== ((sb.grid[i] && sb.grid[i][x]) || 0)) {
            ok = false;
            break verify;
          }
        }
      }
    }
  } catch (e) {
    showEditNote(tPlain("fumen.exportFailed"));
    return;
  }
  if (inp) inp.value = code;
  try {
    if (navigator.clipboard) navigator.clipboard.writeText(code);
  } catch (_) {
    log.debug("practice/fumen.fumenExport", _);
  }
  showEditNote(
    ok
      ? tPlain(comment ? "fumen.copiedQuiz" : "fumen.copied", { name: boardName(sb) })
      : tPlain("fumen.unverified"),
  );
}

/** Reads the fumen code in the box into the board library. */
export async function fumenImport() {
  const inp = $("fumenInput");
  const raw = inp ? inp.value.trim() : "";
  if (!raw) {
    showEditNote(tPlain("fumen.pasteFirst"));
    return;
  }
  const m = raw.replace(/\s+/g, "").match(/[vmd]1[01]\d@[A-Za-z0-9+\/?]+/i);
  const code = m ? m[0] : raw;
  let lib;
  try {
    lib = await fumenLib();
  } catch (e) {
    showEditNote(e.message);
    return;
  }
  let pages;
  try {
    pages = lib.decode(code);
  } catch (_) {
    pages = null;
  }
  if (!pages || !pages.length) {
    showEditNote(tPlain("fumen.invalid"));
    return;
  }
  let pg0 = null;
  for (const pg of pages) {
    if (pg && pg.field) {
      pg0 = pg;
      break;
    }
  }
  if (!pg0) {
    showEditNote(tPlain("fumen.noBoard"));
    return;
  }

  const g = fumenReadFieldGrid(pg0.field, 10, 23);
  const dropped = g.slice(0, g.length - 20).some((r) => r.some((v) => v));
  const grid = g.slice(g.length - 20);
  if (!grid.some((r) => r.some((v) => v))) {
    showEditNote(tPlain("fumen.empty"));
    return;
  }
  addBoardEntry(grid, 10, 20, true);
  const ent = selectedBoard();
  const facts = [];
  if (ent) {
    ent.name = tPlain("library.fumenName", { n: String(configState.practice.boards.length) });
    const sq = fumenParseQuiz(pages);
    if (sq) {
      ent.seq = sq;
      facts.push(tPlain("fumen.extraQueue"));
    }
    if (pages.length > 1) facts.push(tPlain("fumen.extraPage", { n: String(pages.length) }));
    savePractice();
    renderBoardList();
  }
  if (dropped) facts.push(tPlain("fumen.extraDropped"));
  showEditNote([tPlain("fumen.imported"), ...facts].join(FACT_SEPARATOR));
}
