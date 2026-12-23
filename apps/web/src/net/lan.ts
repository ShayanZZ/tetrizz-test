// @ts-nocheck
import { checkPeerVersion, PROTOCOL_VERSION } from "@tetrizz/protocol";
import { clock } from "../core/clock";
import { applyStatic, onLocaleChange, tPlain } from "../i18n";
import { gameRandom } from "../core/random";
import { log } from "../core/logger";
import { storage } from "../core/storage";
import { goBack, showScreen } from "../game/game";
import { askConfirm, showGameAlert } from "../ui/confirm";
import { PLAYER_COLORS } from "../ui/brand";
import { versusLobbyState } from "../versus/lobby";
import {
  LAN_TITLE_KEY,
  ONLINE_TITLE_KEY,
  lanAddPlayersTip,
  lanCameraPromptHtml,
  lanCameraUnavailableHtml,
  lanHelpHtml,
  lanImageUnreadableHtml,
  lanLeaveConfirmHtml,
  lanLibsMissingHtml,
  lanNoPlayersHtml,
  lanNoQrHtml,
  lanPlayersListHtml,
  lanQrTooLargeText,
  lanShareTitle,
  lanStatusText,
  setMarkedText,
} from "./lan-labels";
import { defaultPlayerName } from "./online-labels";
import { onlineSessionState } from "./online-session";
import { netSend, receiveEnvelope } from "./transport";
import {
  roomPwdH,
  renderOnlineLists,
  showOnlineLobbyUI,
  updateOnlinePlayerList,
} from "./online-lobby";

/**
 * LAN play without a server: the screens that pair two devices by QR code, and the state of the peer
 * links.
 */

/** The peer connections, camera scan and screen state of LAN play. */
export const lanState = {
  lanPCs: new Set(),
  lanPeers: new Set(),
  lanDC: null,
  lanPendingPC: null,
  lanPendingChannel: null,
  lanGuestPC: null,
  lanCameraStream: null,
  lanScanActive: false,
  lanScanRaf: null,
  lanUiMode: "",
  lanCurrentCode: "",
  lanFromLobby: false,
  lanLobbyTimer: null,
  // The last status line (what it says is written from this, so a language change can write it again),
  // whether the list of connected players shows players or the note that there are none, and whether the
  // QR canvas holds the note that the code is too long for a QR.
  lanStatus: null,
  lanListLive: false,
  lanQrFailed: false,
};

function lanName() {
  const li = document.getElementById("lanUsername");
  let v = "";
  if (li && li.value.trim()) v = li.value.trim();
  else v = (storage.get("tetris_username") || "").trim();
  v = v.toUpperCase().slice(0, 12);
  return v || defaultPlayerName();
}

function lanRenderStatus() {
  const el = document.getElementById("lanStatus");
  if (!el) return;
  const st = lanState.lanStatus;
  el.textContent = lanStatusText(st ? st.id : "waiting", st ? st.detail : undefined);
}

// `id` is a LanStatusId of `net/lan-labels.ts`; `detail` is the browser's own error text, where there is one.
function lanSetStatus(id, detail) {
  if (!document.getElementById("lanStatus")) return;
  lanState.lanStatus = { id, detail };
  lanRenderStatus();
}

function ensureLanLibs() {
  if (typeof qrcode === "undefined" || typeof jsQR === "undefined") {
    showGameAlert(lanLibsMissingHtml());
    return false;
  }
  return true;
}

function lanEncodeDesc(desc) {
  const s = JSON.stringify(desc);
  try {
    return btoa(s);
  } catch (_) {
    return btoa(encodeURIComponent(s));
  }
}

function lanDecodeDesc(str) {
  let raw = String(str || "")
    .replace(/\s+/g, "")
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  while (raw.length % 4) raw += "=";
  const s = atob(raw);
  try {
    return JSON.parse(s);
  } catch (_) {
    return JSON.parse(decodeURIComponent(s));
  }
}

function lanRoomCode() {
  return "LAN";
}

function lanSetScreenTitle(key) {
  const lobby = document.getElementById("onlineLobby");
  if (!lobby) return;
  const root = lobby.closest(".screen") || lobby.closest(".menu-screen") || lobby.parentElement;
  if (!root) return;
  const title = root.querySelector(".bar-title");
  if (!title) return;
  setMarkedText(title, key);
}

function lanStopLobbyRefresh() {
  if (lanState.lanLobbyTimer) {
    clearInterval(lanState.lanLobbyTimer);
    lanState.lanLobbyTimer = null;
  }
}

function lanStartLobbyRefresh() {
  lanStopLobbyRefresh();
  lanState.lanLobbyTimer = setInterval(function () {
    if (!onlineSessionState.isLanMode) {
      lanStopLobbyRefresh();
      return;
    }
    const lobby = document.getElementById("onlineLobby");
    if (!lobby || lobby.style.display === "none") return;
    if (onlineSessionState.isOnlineHost) {
      netSend("roster", { players: onlineSessionState.onlinePlayersList });
    }
    try {
      renderOnlineLists();
    } catch (_) {
      log.debug("net/lan.lanStartLobbyRefresh", _);
    }
    try {
      updateOnlinePlayerList();
    } catch (_) {
      log.debug("net/lan.lanStartLobbyRefresh#2", _);
    }
  }, 1200);
}

/** Closes the LAN panel and goes back to the room's lobby. */
export function lanReturnToLobby() {
  lanState.lanFromLobby = false;
  const screen = document.getElementById("lanSetupScreen");
  if (screen) screen.style.display = "none";
  document.body.classList.remove("lan-setup-active");
  const setup = document.getElementById("onlineSetup");
  const lobby = document.getElementById("onlineLobby");
  if (setup) setup.style.display = "none";
  if (lobby) lobby.style.display = "block";
  showOnlineLobbyUI();
  lanApplyLobbyBranding();
  lanStartLobbyRefresh();
}

function lanOpenHostPanel() {
  if (!onlineSessionState.isLanMode || !onlineSessionState.isOnlineHost) return;
  lanState.lanFromLobby = true;
  document.body.classList.add("lan-setup-active");
  const setup = document.getElementById("onlineSetup");
  const lobby = document.getElementById("onlineLobby");
  if (setup) setup.style.display = "none";
  if (lobby) lobby.style.display = "none";
  lanInjectScreen();
  const s = document.getElementById("lanSetupScreen");
  if (s) s.style.display = "block";
  lanSetScreenTitle(LAN_TITLE_KEY);
  lanShowHostPanel();
}

// The room code box and the room password box of the Online lobby are hidden in LAN mode (a LAN room has
// neither). They are found by what they hold, not by their words, which a language changes.
function lanSetCodeBoxes(hide) {
  for (const id of ["displayRoomCode", "olPwdBox"]) {
    const el = document.getElementById(id);
    const box = el && el.closest(".online-lobby-box");
    if (box) box.style.display = hide ? "none" : "";
  }
}

function lanApplyLobbyBranding() {
  if (!onlineSessionState.isLanMode) return;
  lanSetScreenTitle(LAN_TITLE_KEY);
  lanSetCodeBoxes(true);
  let addBtn = document.getElementById("lanAddPlayerBtn");
  if (!addBtn) {
    addBtn = document.createElement("button");
    addBtn.id = "lanAddPlayerBtn";
    addBtn.className = "menu-btn primary";
    setMarkedText(addBtn, "lan.addPlayer");
    addBtn.style.marginTop = "10px";
    const anchor =
      document.getElementById("btnStartMatch") ||
      document.querySelector("#onlineLobby .start-wrap");
    if (anchor && anchor.parentNode) {
      const wrapper = document.createElement("div");
      wrapper.className = "start-wrap";
      wrapper.style.marginTop = "10px";
      wrapper.appendChild(addBtn);
      anchor.parentNode.insertBefore(wrapper, anchor.nextSibling);
    }
  }
  addBtn.style.display = onlineSessionState.isOnlineHost ? "" : "none";
  addBtn.onclick = function (e) {
    if (e) e.stopPropagation();

    if (onlineSessionState.isOnlineHost && !lanState.lanPendingPC) {
      lanOpenHostPanel();
      lanCreatePendingOffer();
    } else {
      lanOpenHostPanel();
    }
  };
  const share = document.getElementById("btnShareLink");
  if (share) share.style.display = "none";
}

function restoreOnlineLobbyBranding() {
  lanSetScreenTitle(ONLINE_TITLE_KEY);
  lanSetCodeBoxes(false);
  const addBtn = document.getElementById("lanAddPlayerBtn");
  if (addBtn) addBtn.style.display = "none";
  const copy = document.getElementById("btnCopyCode");
  if (copy) {
    copy.textContent = tPlain("online.copyCode");
    copy.onclick = null;
  }
  const share = document.getElementById("btnShareLink");
  if (share) share.style.display = "";
}

function lanInjectScreen() {
  if (document.getElementById("lanSetupScreen")) return;
  const setup = document.getElementById("onlineSetup");
  const screen = document.createElement("div");
  screen.id = "lanSetupScreen";
  screen.className = "settings";
  screen.style.display = "none";
  screen.innerHTML = `
<div class="step" style="margin-bottom:10px"><span class="lb" data-i18n="lan.playerName"></span><span class="ctl"><input type="text" id="lanUsername" class="tp-name" maxlength="12" data-i18n-attr="placeholder:online.defaultName" value=""></span></div>
<div id="lanMain">
<div class="grp-title" data-i18n="lan.playTitle"></div>
<div class="start-wrap" style="margin-top:min(1.8vh,14px)"><button class="menu-btn primary ol-action-btn" id="btnLanCreate" type="button" data-i18n="online.createRoom"></button></div>
<div class="start-wrap" style="margin-top:min(1.2vh,10px)"><button class="menu-btn primary ol-action-btn" id="btnLanJoin" type="button" data-i18n="online.joinRoom"></button></div>
<div class="start-wrap" style="margin-top:min(1.2vh,10px)"><button class="menu-btn" id="btnLanHelp" type="button" data-i18n="lan.howToBtn"></button></div>
</div>
<div id="lanHelp" style="display:none">
<div class="grp-title" data-i18n="lan.howToTitle"></div>
<div style="font:500 12px/1.7 'IBM Plex Mono',monospace;color:var(--txt,#dfe7f3);padding:0 4px" id="lanHelpSteps"></div>
<div class="start-wrap" style="margin-top:12px"><button class="menu-btn" id="btnLanHelpBack" type="button" data-i18n="lan.back"></button></div>
</div>
<div id="lanActive" style="display:none">
<div class="grp-title" id="lanTitle" data-i18n="lan.roomTitle"></div>
<div class="step"><span class="lb" data-i18n="lan.status"></span><span class="ctl" id="lanStatus" style="color:var(--acchi)"></span></div>
<div id="lanDisplay" style="display:none">
<div style="display:flex;justify-content:center;margin:12px 0"><canvas id="lanQR" style="width:min(70vw,300px);height:auto;background:#fff;border-radius:10px;padding:6px"></canvas></div>
<div style="margin:12px 0"><div style="font:600 11px/1 'IBM Plex Mono',monospace;letter-spacing:.16em;color:var(--mut2);margin-bottom:6px" data-i18n="lan.textCode"></div><textarea id="lanCode" data-i18n-attr="aria-label:lan.textCodeAria" readonly wrap="soft" style="display:block;width:100%;box-sizing:border-box;height:clamp(120px,22vh,200px);resize:none;font:500 12px/1.55 'IBM Plex Mono',monospace;word-break:break-all;overflow:auto;background:var(--p1,#161d2b);border:1px solid var(--line,rgba(148,170,210,.13));border-radius:10px;padding:10px;color:var(--txt,#dfe7f3)"></textarea></div>
<div class="start-wrap" style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap">
<button class="menu-btn" id="btnLanCopy" type="button" data-i18n="online.copyCode"></button>
<button class="menu-btn" id="btnLanRegen" type="button" data-i18n="lan.regenerate"></button>
<button class="menu-btn" id="btnLanDownload" type="button" data-i18n="lan.downloadQr"></button>
<button class="menu-btn" id="btnLanShare" type="button" data-i18n="lan.shareQr"></button>
</div>
</div>

<div id="lanInput">
<div style="margin:12px 0"><div style="font:600 11px/1 'IBM Plex Mono',monospace;letter-spacing:.16em;color:var(--mut2);margin-bottom:6px" id="lanInputLabel" data-i18n="lan.pasteCode"></div><textarea id="lanPaste" data-i18n-attr="aria-label:lan.pasteAria;placeholder:lan.pastePlaceholder" wrap="soft" style="display:block;width:100%;box-sizing:border-box;height:clamp(120px,22vh,200px);resize:none;font:500 12px/1.55 'IBM Plex Mono',monospace;word-break:break-all;overflow:auto;background:var(--p1,#161d2b);border:1px solid var(--line,rgba(148,170,210,.13));border-radius:10px;padding:10px;color:var(--txt,#dfe7f3)"></textarea></div>
<div class="start-wrap" style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap">
<button class="menu-btn" id="btnLanScan" type="button" data-i18n="lan.scanCamera"></button>
<button class="menu-btn" id="btnLanLoadFile" type="button" data-i18n="lan.readFile"></button>
<input type="file" id="lanFileInput" accept="image/*" style="display:none">
<button class="menu-btn primary" id="btnLanConnect" type="button" data-i18n="lan.connectCode"></button>
</div>
</div>



<div class="grp-title" style="margin-top:16px;font-size:12px" data-i18n="lan.connectedPlayers"></div>
<div id="lanPlayersList" style="min-height:20px;padding:8px 0;display:flex;flex-direction:column;gap:6px"></div>
<div class="start-wrap" style="margin-top:14px"><button class="menu-btn primary" id="btnLanGoLobby" type="button" style="display:none" data-i18n="lan.goLobby"></button></div>
<div class="start-wrap" style="margin-top:10px"><button class="menu-btn danger" id="btnLanBackSetup" type="button" data-i18n="lan.back"></button></div>
</div>
`;
  if (setup && setup.parentNode) setup.parentNode.insertBefore(screen, setup);
  else document.body.appendChild(screen);
  applyStatic(screen);
  lanState.lanListLive = false;
  lanFillTexts();

  document.getElementById("btnLanCreate").onclick = lanCreateRoom;
  document.getElementById("btnLanJoin").onclick = lanJoinRoom;
  document.getElementById("btnLanBackSetup").onclick = lanBackToMain;
  document.getElementById("btnLanHelp").onclick = function () {
    document.getElementById("lanMain").style.display = "none";
    document.getElementById("lanHelp").style.display = "block";
  };
  document.getElementById("btnLanHelpBack").onclick = function () {
    document.getElementById("lanHelp").style.display = "none";
    document.getElementById("lanMain").style.display = "block";
  };
  document.getElementById("btnLanGoLobby").onclick = lanEnterOnlineLobby;
  document.getElementById("btnLanCopy").onclick = copyLanCode;
  document.getElementById("btnLanRegen").onclick = function () {
    if (lanState.lanUiMode === "host") lanCreatePendingOffer();
  };
  document.getElementById("btnLanDownload").onclick = downloadLanQR;
  document.getElementById("btnLanShare").onclick = shareLanQR;
  document.getElementById("btnLanScan").onclick = scanLanCamera;
  document.getElementById("btnLanLoadFile").onclick = function () {
    document.getElementById("lanFileInput").click();
  };
  document.getElementById("lanFileInput").onchange = loadLanQRFromFile;
  document.getElementById("btnLanConnect").onclick = function () {
    const paste = document.getElementById("lanPaste");
    const code = paste ? paste.value.trim() : "";
    if (!code) return;
    if (paste) paste.value = "";
    lanHandleIncomingCode(code);
  };
}

/** Drops any earlier links and opens the LAN panel on its menu. */
export function showLanSetupScreen() {
  lanTeardownAll();
  onlineSessionState.isLanMode = true;
  onlineSessionState.netMode = "lan";
  lanState.lanUiMode = "";

  const setup = document.getElementById("onlineSetup");
  const lobby = document.getElementById("onlineLobby");
  if (setup) setup.style.display = "none";
  if (lobby) lobby.style.display = "none";

  lanInjectScreen();
  const screen = document.getElementById("lanSetupScreen");
  if (screen) screen.style.display = "block";
  document.body.classList.add("lan-setup-active");
  lanState.lanFromLobby = false;
  lanStopLobbyRefresh();
  lanSetScreenTitle(LAN_TITLE_KEY);

  lanShowMainMenu();
}

function lanShowMainMenu() {
  lanState.lanUiMode = "";
  const main = document.getElementById("lanMain");
  const active = document.getElementById("lanActive");
  const help = document.getElementById("lanHelp");
  if (main) main.style.display = "block";
  if (active) active.style.display = "none";
  if (help) help.style.display = "none";

  const username = document.getElementById("lanUsername");
  if (username) {
    const stored = storage.get("tetris_username") || "";
    const online = document.getElementById("onlineUsername");
    username.value = stored || (online ? online.value : "");
  }
}

function lanShowHostPanel() {
  lanState.lanUiMode = "host";
  const main = document.getElementById("lanMain");
  const active = document.getElementById("lanActive");
  if (main) main.style.display = "none";
  if (active) active.style.display = "block";

  const titleEl = document.getElementById("lanTitle");
  if (titleEl) setMarkedText(titleEl, "lan.hostTitle");
  const inputLbl = document.getElementById("lanInputLabel");
  if (inputLbl) setMarkedText(inputLbl, "lan.getAnswer");
  const connectBtn = document.getElementById("btnLanConnect");
  if (connectBtn) setMarkedText(connectBtn, "lan.connectAnswer");

  const connWrap = document.getElementById("lanConnectedWrap");
  if (connWrap) connWrap.style.display = "";
  const regenBtn = document.getElementById("btnLanRegen");
  if (regenBtn) regenBtn.style.display = "";
  const display = document.getElementById("lanDisplay");
  if (display)
    display.style.display = lanState.lanCurrentCode && lanState.lanPendingPC ? "block" : "none";
  const input = document.getElementById("lanInput");
  if (input) input.style.display = "block";

  lanUpdateConnected();
  if (!lanState.lanPendingPC) lanCreatePendingOffer();
  else if (lanState.lanCurrentCode) lanDisplayCode(lanState.lanCurrentCode);
}

function lanShowGuestPanel() {
  lanState.lanUiMode = "guest";
  const main = document.getElementById("lanMain");
  const active = document.getElementById("lanActive");
  if (main) main.style.display = "none";
  if (active) active.style.display = "block";

  const titleEl = document.getElementById("lanTitle");
  if (titleEl) setMarkedText(titleEl, "lan.joinTitle");
  const inputLbl = document.getElementById("lanInputLabel");
  if (inputLbl) setMarkedText(inputLbl, "lan.getHostCode");
  const connectBtn = document.getElementById("btnLanConnect");
  if (connectBtn) setMarkedText(connectBtn, "lan.connectJoin");

  const pasteBox = document.getElementById("lanPaste");
  if (pasteBox) pasteBox.focus();
  const connWrap = document.getElementById("lanConnectedWrap");
  if (connWrap) connWrap.style.display = "none";
  const goLobbyBtn = document.getElementById("btnLanGoLobby");
  if (goLobbyBtn) goLobbyBtn.style.display = "none";
  const regenBtn = document.getElementById("btnLanRegen");
  if (regenBtn) regenBtn.style.display = "none";

  const display = document.getElementById("lanDisplay");
  const input = document.getElementById("lanInput");

  if (lanState.lanGuestPC && lanState.lanCurrentCode) {
    if (display) display.style.display = "block";
    if (input) input.style.display = "none";
    lanDisplayCode(lanState.lanCurrentCode);
  } else {
    if (display) display.style.display = "none";
    if (input) input.style.display = "block";
    lanSetStatus("scanHostCode");
  }
}

/** The BACK button of the LAN panel; asks first when leaving would end a room with players. */
export function lanBackToMain() {
  if (lanState.lanFromLobby !== undefined && lanState.lanFromLobby) {
    lanReturnToLobby();
    return;
  }
  if (lanState.lanUiMode === "host" || lanState.lanUiMode === "guest") {
    if (onlineSessionState.onlineRoomId && onlineSessionState.onlinePlayersList.length > 0) {
      askConfirm(lanLeaveConfirmHtml(), tPlain("confirm.leave"), function () {
        lanTeardownAll();
        lanShowMainMenu();
      });
    } else {
      lanTeardownAll();
      lanShowMainMenu();
    }
    return;
  }
  leaveLanMode();
  const ov = document.querySelector(".overlay:not(.hidden)") || document.getElementById("ovStart");
  if (ov) {
    showScreen(ov, "multiplayer");
  } else if (ov) {
    goBack(ov);
  }
}

/** Leaves LAN play and restores the ordinary online screen. */
export function leaveLanMode() {
  lanTeardownAll();
  lanStopLobbyRefresh();
  lanState.lanFromLobby = false;
  document.body.classList.remove("lan-setup-active");
  restoreOnlineLobbyBranding();
  const screen = document.getElementById("lanSetupScreen");
  if (screen) screen.style.display = "none";
  const setup = document.getElementById("onlineSetup");
  const lobby = document.getElementById("onlineLobby");
  if (setup) setup.style.display = "flex";
  if (lobby) lobby.style.display = "none";
  onlineSessionState.isLanMode = false;
  onlineSessionState.netMode = "supabase";
}

/** Makes this page the host of a new LAN room. */
export function lanCreateRoom() {
  if (!ensureLanLibs()) return;
  lanTeardownAll();

  onlineSessionState.isLanMode = true;
  onlineSessionState.netMode = "lan";

  onlineSessionState.isOnlineHost = true;

  onlineSessionState.onlineMyName = lanName();
  storage.set("tetris_username", onlineSessionState.onlineMyName);

  onlineSessionState.onlineHostId = onlineSessionState.myPlayerId;
  onlineSessionState.onlineRoomId = lanRoomCode();
  onlineSessionState.onlineSeed = Math.floor(gameRandom() * 1e9);
  onlineSessionState.onlineRoomPwd = "";

  onlineSessionState.onlinePlayersList = [
    {
      id: onlineSessionState.myPlayerId,
      username: onlineSessionState.onlineMyName.toUpperCase(),
      state: { role: "player", joined: clock.wall(), ready: false },
    },
  ];

  lanShowHostPanel();
  lanSetStatus("creatingRoom");
}

/** Starts joining a LAN room as a guest. */
export function lanJoinRoom() {
  if (!ensureLanLibs()) return;
  lanTeardownAll();

  onlineSessionState.isLanMode = true;
  onlineSessionState.netMode = "lan";

  onlineSessionState.isOnlineHost = false;

  onlineSessionState.onlineMyName = lanName();
  storage.set("tetris_username", onlineSessionState.onlineMyName);

  lanShowGuestPanel();
}

function lanRenderPlayers() {
  const listEl = document.getElementById("lanPlayersList");
  if (!listEl) return;
  listEl.innerHTML = lanState.lanListLive
    ? lanPlayersListHtml(
        onlineSessionState.onlinePlayersList,
        onlineSessionState.myPlayerId,
        onlineSessionState.onlineHostId,
        PLAYER_COLORS,
      )
    : lanNoPlayersHtml();
}

// What code writes into the LAN screen (the status line, the help steps, the list of players): written
// when the screen is made and again after a language change.
function lanFillTexts() {
  const help = document.getElementById("lanHelpSteps");
  if (help) help.innerHTML = lanHelpHtml();
  lanRenderPlayers();
  lanRenderStatus();
}

function lanUpdateConnected() {
  lanState.lanListLive = true;
  lanRenderPlayers();
  const go = document.getElementById("btnLanGoLobby");
  if (go)
    go.style.display =
      onlineSessionState.isOnlineHost && onlineSessionState.onlinePlayersList.length > 1
        ? ""
        : "none";
}

function lanDisplayCode(code) {
  lanState.lanCurrentCode = code;
  const display = document.getElementById("lanDisplay");
  const area = document.getElementById("lanCode");
  if (display) display.style.display = "block";
  if (area) area.value = code;
  generateLanQR(code);
}

function lanClosePending() {
  if (lanState.lanPendingPC) {
    const pc = lanState.lanPendingPC;
    lanState.lanPendingPC = null;
    lanState.lanPendingChannel = null;
    lanState.lanPCs.delete(pc);
    try {
      pc.close();
    } catch (_) {
      log.debug("net/lan.lanClosePending", _);
    }
  }
}

function lanCreatePendingOffer() {
  if (!onlineSessionState.isOnlineHost) return;
  lanClosePending();
  lanSetStatus("creatingOffer");

  const pc = new RTCPeerConnection({ iceServers: [] });
  lanState.lanPendingPC = pc;

  const channel = pc.createDataChannel("tetrizz");
  lanState.lanPendingChannel = channel;
  channel.lanPC = pc;
  setupLanChannel(channel, true, true);

  pc.onconnectionstatechange = function () {
    if (pc !== lanState.lanPendingPC) return;
    if (pc.connectionState === "failed") lanSetStatus("connectionFailed");
  };

  let lanOfferDone = false;
  function finishOffer() {
    if (lanOfferDone || pc !== lanState.lanPendingPC) return;
    if (!pc.localDescription) return;
    lanOfferDone = true;
    const code = lanEncodeDesc(pc.localDescription);
    lanDisplayCode(code);
    lanSetStatus("waitingAnswer");
  }

  pc.onicecandidate = function (e) {
    if (pc !== lanState.lanPendingPC) return;
    if (!e.candidate) finishOffer();
  };

  pc.onicegatheringstatechange = function () {
    if (pc !== lanState.lanPendingPC) return;
    if (pc.iceGatheringState === "complete") finishOffer();
  };

  pc.createOffer()
    .then(function (offer) {
      if (pc !== lanState.lanPendingPC) return;
      return pc.setLocalDescription(offer);
    })
    .then(function () {
      setTimeout(function () {
        if (pc === lanState.lanPendingPC && pc.localDescription) {
          const code = lanEncodeDesc(pc.localDescription);
          lanDisplayCode(code);
          lanSetStatus("waitingAnswer");
        }
      }, 3000);
    })
    .catch(function () {
      lanSetStatus("offerFailed");
    });
}

async function lanLoadAnswer(code) {
  if (!lanState.lanPendingPC) {
    lanSetStatus("offerFirst");
    lanCreatePendingOffer();
    return;
  }
  try {
    const answer = lanDecodeDesc(code);
    if (!answer || !answer.type || !answer.sdp) {
      lanSetStatus("badAnswerFormat");
      return;
    }
    await lanState.lanPendingPC.setRemoteDescription(answer);
    lanSetStatus("connectingChannel");
  } catch (err) {
    console.error("[LAN] Failed to load answer:", err);
    lanSetStatus("badAnswerCode", err.message);
  }
}

async function lanGuestProcessOffer(code) {
  if (!ensureLanLibs()) return;
  lanTeardownAll();

  onlineSessionState.isLanMode = true;
  onlineSessionState.netMode = "lan";

  onlineSessionState.isOnlineHost = false;

  lanState.lanUiMode = "guest";
  lanSetStatus("generatingAnswer");

  const pc = new RTCPeerConnection({ iceServers: [] });
  lanState.lanGuestPC = pc;

  pc.onconnectionstatechange = function () {
    if (pc !== lanState.lanGuestPC) return;
    if (pc.connectionState === "failed") lanSetStatus("connectionFailed");
  };

  pc.ondatachannel = function (e) {
    setupLanChannel(e.channel, false, false);
  };

  let lanAnswerDone = false;
  function finishAnswer() {
    if (lanAnswerDone || pc !== lanState.lanGuestPC) return;
    if (!pc.localDescription) return;
    lanAnswerDone = true;
    const answerCode = lanEncodeDesc(pc.localDescription);
    lanDisplayCode(answerCode);
    const input = document.getElementById("lanInput");
    if (input) input.style.display = "none";
    lanSetStatus("sendAnswer");
  }

  pc.onicecandidate = function (e) {
    if (pc !== lanState.lanGuestPC) return;
    if (!e.candidate) finishAnswer();
  };

  pc.onicegatheringstatechange = function () {
    if (pc !== lanState.lanGuestPC) return;
    if (pc.iceGatheringState === "complete") finishAnswer();
  };

  try {
    const offer = lanDecodeDesc(code);
    await pc.setRemoteDescription(offer);
    lanSetStatus("creatingAnswer");
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    setTimeout(function () {
      finishAnswer();
    }, 4000);
  } catch (_) {
    lanSetStatus("badHostCode");
    const input = document.getElementById("lanInput");
    if (input) input.style.display = "block";
  }
}

function setupLanChannel(channel, host, pending) {
  channel.onopen = function () {
    if (host) {
      if (pending) {
        if (lanState.lanPendingChannel === channel) {
          lanState.lanPendingPC = null;
          lanState.lanPendingChannel = null;
        }
        if (channel.lanPC) lanState.lanPCs.add(channel.lanPC);
        lanState.lanPeers.add(channel);
        lanSetStatus("playerConnected");
      } else {
        lanState.lanPeers.add(channel);
      }
    } else {
      lanState.lanDC = channel;
      onlineSessionState.isOnlineHost = false;
      log.debug("lan", "[LAN] Guest data channel opened, sending hello");

      const sendHello = function () {
        if (lanState.lanDC && lanState.lanDC.readyState === "open") {
          try {
            lanState.lanDC.send(
              JSON.stringify({
                t: "hello",
                id: onlineSessionState.myPlayerId,
                name: onlineSessionState.onlineMyName,
                v: PROTOCOL_VERSION,
              }),
            );
            log.debug("lan", "[LAN] Hello sent to host");
          } catch (err) {
            console.error("[LAN] Failed to send hello:", err);

            setTimeout(sendHello, 100);
          }
        }
      };
      sendHello();
      lanSetStatus("waitingHost");
    }
  };

  channel.onmessage = function (e) {
    lanOnMessage(e, channel, host);
  };

  channel.onclose = function () {
    lanState.lanPeers.delete(channel);
    if (host && channel.lanPid) {
      const pid = channel.lanPid;
      const p = onlineSessionState.onlinePlayersList.find((x) => x.id === pid);
      onlineSessionState.onlinePlayersList = onlineSessionState.onlinePlayersList.filter(
        (x) => x.id !== pid,
      );
      netSend("roster", { players: onlineSessionState.onlinePlayersList });
      netSend("left", { sender: pid, name: p ? p.username : "" });
      if (lanState.lanUiMode === "host") lanUpdateConnected();
    }
    if (lanState.lanDC === channel) lanState.lanDC = null;
  };
}

function lanOnMessage(e, channel, host) {
  let d;
  try {
    d = JSON.parse(e.data);
  } catch (_) {
    return;
  }

  if (host) {
    if (d && d.t === "hello") {
      if (checkPeerVersion(d.v) !== "ok") {
        log.debug("lan", "[LAN] Refused a guest that speaks protocol version " + d.v);
        if (lanState.lanUiMode === "host") lanSetStatus("otherVersion");
        try {
          channel.close();
        } catch (_) {
          log.debug("net/lan.lanOnMessage", _);
        }
        return;
      }
      channel.lanPid = d.id;
      const name =
        String(d.name || defaultPlayerName())
          .toUpperCase()
          .slice(0, 12) || defaultPlayerName();
      if (!onlineSessionState.onlinePlayersList.find((p) => p.id === d.id)) {
        onlineSessionState.onlinePlayersList.push({
          id: d.id,
          username: name,
          state: { role: "player", joined: clock.wall(), ready: false },
        });
      }
      log.debug(
        "lan",
        "[LAN] Player joined:",
        name,
        "Total players:",
        onlineSessionState.onlinePlayersList.length,
      );

      setTimeout(function () {
        netSend("roster", { players: onlineSessionState.onlinePlayersList });
        const settings = relaySettings();
        settings.hostId = onlineSessionState.myPlayerId;
        settings.roomId = onlineSessionState.onlineRoomId;
        netSend("settings", settings);
        renderOnlineLists();
        updateOnlinePlayerList();
      }, 200);

      if (lanState.lanUiMode === "host") {
        lanUpdateConnected();
        lanSetStatus("playerJoined");
      }
      return;
    }
    receiveEnvelope("lan", d);
    lanRelay(d, channel);
    return;
  }

  receiveEnvelope("lan", d);
}

function lanRelay(d, fromChannel) {
  if (!onlineSessionState.isOnlineHost) return;
  let s;
  try {
    s = JSON.stringify(d);
  } catch (_) {
    return;
  }
  for (const ch of lanState.lanPeers) {
    if (ch !== fromChannel && ch.readyState === "open") {
      try {
        ch.send(s);
      } catch (_) {
        log.debug("net/lan.lanRelay", _);
      }
    }
  }
}

/** Moves from the pairing screens to the lobby. */
export function lanEnterOnlineLobby() {
  document.body.classList.remove("lan-setup-active");
  const screen = document.getElementById("lanSetupScreen");
  if (screen) screen.style.display = "none";

  const setup = document.getElementById("onlineSetup");
  const lobby = document.getElementById("onlineLobby");
  if (setup) setup.style.display = "none";
  if (lobby) lobby.style.display = "block";

  showOnlineLobbyUI();
  lanApplyLobbyBranding();
  renderOnlineLists();
  updateOnlinePlayerList();
  setTimeout(function () {
    renderOnlineLists();
    updateOnlinePlayerList();
  }, 120);
  lanState.lanFromLobby = false;
  lanStartLobbyRefresh();

  if (onlineSessionState.isOnlineHost) {
    const rc = document.getElementById("displayRoomCode");
    if (rc) {
      rc.style.cursor = "pointer";
      rc.title = lanAddPlayersTip();
      rc.setAttribute("data-i18n-attr", "title:lan.addPlayersTip");
      rc.onclick = lanOpenHostPanel;
    }
  }
}

/** Stops the camera and closes every LAN connection. */
export function lanTeardownAll() {
  stopLanScan();
  lanClosePending();
  for (const pc of lanState.lanPCs) {
    try {
      pc.close();
    } catch (_) {
      log.debug("net/lan.lanTeardownAll", _);
    }
  }
  lanState.lanPCs.clear();
  lanState.lanPeers.clear();
  if (lanState.lanGuestPC) {
    try {
      lanState.lanGuestPC.close();
    } catch (_) {
      log.debug("net/lan.lanTeardownAll#2", _);
    }
  }
  lanState.lanGuestPC = null;
  lanState.lanDC = null;

  onlineSessionState.onlineRoomId = null;
  lanState.lanCurrentCode = "";
}

function generateLanQR(text) {
  const canvas = document.getElementById("lanQR");
  if (!canvas) return;
  if (typeof qrcode === "undefined") {
    lanSetStatus("qrMissing");
    return;
  }
  try {
    const qr = qrcode(0, "L");
    qr.addData(text);
    qr.make();
    const count = qr.getModuleCount();
    const cell = Math.max(2, Math.floor(640 / count));
    const size = count * cell;
    canvas.width = size;
    canvas.height = size;
    lanState.lanQrFailed = false;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = "#000000";
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.isDark(r, c)) ctx.fillRect(c * cell, r * cell, cell, cell);
      }
    }
  } catch (_) {
    canvas.width = 260;
    canvas.height = 80;
    lanState.lanQrFailed = true;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#9e2430";
    ctx.font = "12px monospace";
    ctx.fillText(lanQrTooLargeText(), 10, 40);
  }
}

function copyLanCode() {
  const area = document.getElementById("lanCode");
  if (!area) return;
  area.focus();
  area.select();
  area.setSelectionRange(0, 999999);
  try {
    navigator.clipboard.writeText(area.value);
  } catch (_) {
    try {
      document.execCommand("copy");
    } catch (__) {
      log.debug("net/lan.copyLanCode", __);
    }
  }
}

function downloadLanQR() {
  const canvas = document.getElementById("lanQR");
  if (!canvas) return;
  const a = document.createElement("a");
  a.download = "tetrizz-lan-code.png";
  a.href = canvas.toDataURL("image/png");
  a.click();
}

async function shareLanQR() {
  const canvas = document.getElementById("lanQR");
  if (!canvas) return;
  canvas.toBlob(async function (blob) {
    if (!blob) {
      downloadLanQR();
      return;
    }
    const file = new File([blob], "tetrizz-lan-code.png", { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: lanShareTitle() });
        return;
      } catch (_) {
        log.debug("net/lan.shareLanQR", _);
      }
    }
    downloadLanQR();
  });
}

function lanCleanCode(code) {
  return String(code || "")
    .replace(/\s+/g, "")
    .trim();
}

function lanHandleIncomingCode(code) {
  const c = lanCleanCode(code);
  if (!c) {
    lanSetStatus("emptyCode");
    return;
  }
  if (lanState.lanUiMode === "host") lanLoadAnswer(c);
  else if (lanState.lanUiMode === "guest") lanGuestProcessOffer(c);
  else lanSetStatus("openFirst");
}

async function decodeLanCanvas(canvas) {
  if ("BarcodeDetector" in window) {
    try {
      const detector = new BarcodeDetector({ formats: ["qr_code"] });
      const codes = await detector.detect(canvas);
      if (codes && codes.length) return codes[0].rawValue;
    } catch (_) {
      log.debug("net/lan.decodeLanCanvas", _);
    }
  }
  if (typeof jsQR === "function") {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const code = jsQR(imageData.data, imageData.width, imageData.height);
    if (code) return code.data;
  }
  return null;
}

async function scanLanCamera() {
  if (!ensureLanLibs()) return;
  const old = document.getElementById("lanCameraOverlay");
  if (old) old.remove();

  try {
    lanState.lanCameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
    });
  } catch (_) {
    showGameAlert(lanCameraUnavailableHtml());
    return;
  }

  const overlay = document.createElement("div");
  overlay.id = "lanCameraOverlay";
  overlay.style.cssText =
    "position:fixed;inset:0;background:rgba(0,0,0,.94);z-index:100000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:20px";
  overlay.innerHTML = lanCameraPromptHtml();

  const video = document.createElement("video");
  video.setAttribute("playsinline", "");
  video.style.cssText = "width:min(90vw,420px);border-radius:10px;background:#000";
  overlay.appendChild(video);

  const cancel = document.createElement("button");
  cancel.className = "menu-btn danger";
  setMarkedText(cancel, "common.cancel");
  overlay.appendChild(cancel);

  document.body.appendChild(overlay);
  video.srcObject = lanState.lanCameraStream;
  await video.play();

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  lanState.lanScanActive = true;

  cancel.onclick = function () {
    stopLanScan();
    overlay.remove();
  };

  async function tick() {
    if (!lanState.lanScanActive) return;
    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const text = await decodeLanCanvas(canvas);
      if (text) {
        stopLanScan();
        overlay.remove();
        lanHandleIncomingCode(text);
        return;
      }
    }
    lanState.lanScanRaf = requestAnimationFrame(tick);
  }
  tick();
}

function stopLanScan() {
  lanState.lanScanActive = false;
  if (lanState.lanScanRaf) cancelAnimationFrame(lanState.lanScanRaf);
  lanState.lanScanRaf = null;
  if (lanState.lanCameraStream) {
    lanState.lanCameraStream.getTracks().forEach(function (t) {
      t.stop();
    });
    lanState.lanCameraStream = null;
  }
}

async function loadLanQRFromFile(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  if (!ensureLanLibs()) return;
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = async function () {
    try {
      const canvas = document.createElement("canvas");
      const max = 1800;
      let w = img.width,
        h = img.height;
      if (w > max || h > max) {
        const ratio = Math.min(max / w, max / h);
        w = Math.round(w * ratio);
        h = Math.round(h * ratio);
      }
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, w, h);
      const text = await decodeLanCanvas(canvas);
      if (text) lanHandleIncomingCode(text);
      else showGameAlert(lanNoQrHtml());
    } finally {
      URL.revokeObjectURL(url);
      e.target.value = "";
    }
  };
  img.onerror = function () {
    URL.revokeObjectURL(url);
    e.target.value = "";
    showGameAlert(lanImageUnreadableHtml());
  };
  img.src = url;
}

/** State of the relay room: connections, the join in progress and retries. */
export const RELAY = {
  peer: null,
  hostConn: null,
  conns: new Map(),
  joined: false,
  joinTimer: null,
  joiningRoom: "",
  pendingPwd: "",
  ice: null,
  retry: 0,
};

/**
 * The rules the host sends to others: the lobby settings without the players, plus seed and password
 * hash.
 */
export function relaySettings() {
  const s = Object.assign({}, versusLobbyState.vs);
  delete s.players;
  s.seed = onlineSessionState.onlineSeed;
  s.pwdH = roomPwdH();
  return s;
}

// A language change: the marked texts are filled in by `applyStatic`; this writes what code wrote.
onLocaleChange(() => {
  if (!document.getElementById("lanSetupScreen")) return;
  lanFillTexts();
  if (lanState.lanQrFailed && lanState.lanCurrentCode) generateLanQR(lanState.lanCurrentCode);
});
