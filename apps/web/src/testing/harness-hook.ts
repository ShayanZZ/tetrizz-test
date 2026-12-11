// @ts-nocheck
import { PIECES } from "@tetrizz/core";
import { configState } from "../core/config";
import { emitEvent } from "../core/events";
import { game } from "../game/state";
import {
  hideAllOverlays,
  startCountdown,
  doHold,
  softStep,
  hardDrop,
  showScreen,
  togglePause,
  gameOver,
  quitToMenu,
} from "../game/game";
import { openInstallPop } from "../ui/install";
import { pseudoMessage } from "../core/i18n";
import { chooseLanguage } from "../ui/language-picker";
import { availableLocales, currentLocale, i18nState, setLocale, useMessagesForTest } from "../i18n";
import { messages as englishMessages } from "../i18n/locales/en";
import { toast } from "../ui/toast";
import { movePiece, tryRotate } from "../render/render";
import { selectMode, snapOpts } from "../ui/settings";
import { loadVs, versusLobbyState, MP } from "../versus/lobby";
import { vsMatchEnd, vsRoundEnd, vsStartMatch, vsUpdateHud } from "../versus/rounds";
import { $ } from "../ui/layout";
import { rpEntryData } from "../replay/replay";
import { calcLockLabel } from "../versus/garbage";

/** The options snapshot as v1.2.0 produced it: without the settings added after that release. */
function legacyOptsSnapshot(): string {
  const opts = JSON.parse(snapOpts());
  delete opts.motion;
  delete opts.onlineBackend;
  delete opts.adaptive;
  return JSON.stringify(opts);
}

const hash = (s) => {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(16);
};

/**
 * Replaces the regression harness's `window.__h` with accessors bound to this build's modules.
 * It does nothing unless the harness has already created `window.__h`, so normal pages never
 * expose internals.
 */
export function installHarnessHook() {
  if (!window.__h) return;
  window.__h = {
    startSolo(m) {
      selectMode(m);
      hideAllOverlays();
      startCountdown();
    },
    act(name, arg) {
      if (name === "move") return movePiece(arg);
      if (name === "rotate") return tryRotate(arg);
      if (name === "hold") return doHold();
      if (name === "soft") return softStep();
      if (name === "drop") return hardDrop();
    },
    snap() {
      return {
        state: game.state,
        mode: configState.mode,
        score: game.score,
        lines: game.lines,
        level: game.level,
        combo: game.combo,
        maxCombo: game.maxCombo,
        b2b: game.b2bChain,
        pieces: game.pieces,
        hold: game.hold === null ? -1 : game.hold,
        cur: game.piece ? game.piece.type : -1,
        px: game.piece ? game.piece.x : -1,
        rot: game.piece ? game.piece.rot : -1,
        board: hash(JSON.stringify(game.board)),
      };
    },
    startVs(cfg) {
      localStorage.setItem("tetris_vsbot", JSON.stringify(cfg));
      loadVs();
      selectMode("vsbot");
      hideAllOverlays();
      vsStartMatch();
    },
    vsSnap() {
      return {
        state: game.state,
        active: !!versusLobbyState.vsActive,
        round: versusLobbyState.vsRound,
        wins: MP.wins.slice(0, 4),
        stations: MP.stations.map((st) => ({
          pieces: st.pieces,
          timeMs: Math.round(st.timeMs),
          lines: st.lines,
          alive: st.alive,
          isBot: !!st.isBot,
        })),
      };
    },
    async profileSummary() {
      const txt = (n) => {
        showScreen($("ovStart"), n);
        const s = document.querySelector(".menu-screen.active");
        return s ? s.innerText.replace(/\s+/g, " ").trim() : "";
      };
      const list = JSON.parse(localStorage.getItem("tetris_replays") || "[]");
      const replays = [];
      for (const r of list) {
        const d = await rpEntryData(r);
        replays.push({
          id: r.id,
          dur: r.dur,
          nR: r.nR,
          rounds: d ? d.rounds.length : -1,
          frames: d ? d.rounds.reduce((a, x) => a + x.frames.length, 0) : -1,
        });
      }
      return {
        opts: legacyOptsSnapshot(),
        mode: configState.mode,
        scoresText: txt("scores"),
        replaysText: txt("replays"),
        replays,
      };
    },
    showScreen(name) {
      showScreen($("ovStart"), name);
    },
    openInstallPop() {
      openInstallPop();
    },
    toast(message) {
      toast(message);
    },
    /** The string table: a language made of changed English (`pseudo`), a given table, or back to English. */
    i18n: {
      pseudo() {
        const table = {};
        for (const [key, text] of Object.entries(englishMessages)) table[key] = pseudoMessage(text);
        useMessagesForTest(table, { id: "xx", dir: "ltr" });
      },
      use(table, meta) {
        useMessagesForTest(table, meta);
      },
      reset() {
        useMessagesForTest(null);
      },
      set(id) {
        return setLocale(id, true);
      },
      /** The language list's own choose step: a failed load shows the note and keeps the language. */
      pick(id) {
        return chooseLanguage(id);
      },
      available() {
        return availableLocales().map((meta) => meta.id);
      },
      locale() {
        return {
          id: currentLocale(),
          dir: i18nState.meta.dir,
          lang: document.documentElement.lang,
          htmlDir: document.documentElement.dir,
        };
      },
      keys() {
        return Object.keys(englishMessages);
      },
      english() {
        return { ...englishMessages };
      },
    },
    /** In-game text (Phase 10e-3a): set game fields, set board cells, name a lock. */
    text: {
      setGame(fields) {
        Object.assign(game, fields);
      },
      setCells(cells) {
        for (const [r, c, v] of cells) game.board[r][c] = v;
      },
      lockLabel(nRows, spin, type) {
        return calcLockLabel(nRows, spin, type).label;
      },
      /** The words of a versus match (Phase 10e-3b): end a round or the match on demand, set the numbers shown. */
      vs: {
        roundEnd(slot) {
          vsRoundEnd(slot);
        },
        matchEnd(gi) {
          clearTimeout(versusLobbyState.vsRoundT);
          vsMatchEnd(gi);
        },
        setCum(slot, fields) {
          Object.assign(MP.cum[slot], fields);
        },
        setWins(list) {
          list.forEach((w, i) => {
            MP.wins[i] = w;
          });
        },
        setRound(n) {
          versusLobbyState.vsRound = n;
          vsUpdateHud();
        },
        /** The banner elements, in board order (a test can watch them change). */
        elements() {
          return MP.stations.map((st) => st.bannerEl);
        },
        /** What each board's banner shows now, in board order. */
        banners() {
          return MP.stations.map((st) => (st.bannerEl ? st.bannerEl.textContent : null));
        },
      },
    },
    togglePause() {
      togglePause();
    },
    gameOver() {
      gameOver();
    },
    quitToMenu() {
      quitToMenu();
    },
    wantUpdateCheck() {
      emitEvent("updateCheckWanted");
    },
    shapes() {
      return PIECES.map((p) => p.cells);
    },
    board() {
      return JSON.parse(JSON.stringify(game.board));
    },
  };
}
