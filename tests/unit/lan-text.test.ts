import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { pseudoMessage } from "../../apps/web/src/core/i18n";
import { escapeHtml } from "../../apps/web/src/core/escape";
import { messages } from "../../apps/web/src/i18n/locales/en";
import { useMessagesForTest } from "../../apps/web/src/i18n";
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
  type LanStatusId,
} from "../../apps/web/src/net/lan-labels";

const web = resolve(__dirname, "../../apps/web/src");

function pseudoTable(): Record<string, string> {
  return Object.fromEntries(Object.entries(messages).map(([k, v]) => [k, pseudoMessage(v)]));
}

beforeAll(() => {
  vi.stubGlobal("document", { documentElement: {}, querySelectorAll: () => [] });
});
afterAll(() => {
  vi.unstubAllGlobals();
});
afterEach(() => useMessagesForTest(null));

/** The six help steps as `net/lan.ts` wrote them before the string table. */
const OLD_HELP = [
  '<p style="margin:0 0 10px"><b style="color:var(--acchi,#7c8cc7)">STEP 1 — SAME NETWORK</b><br>All devices must be on the <b>same WiFi</b>.<br>No modem? One phone can enable its <b>Hotspot</b> and others connect to it. This works exactly like a local WiFi — no internet needed.</p>',
  '<p style="margin:0 0 10px"><b style="color:var(--acchi,#7c8cc7)">STEP 2 — HOST CREATES</b><br>One player taps <b>CREATE ROOM</b>. A QR code and a long text code appear.</p>',
  '<p style="margin:0 0 10px"><b style="color:var(--acchi,#7c8cc7)">STEP 3 — GUEST GETS CODE</b><br>The other player taps <b>JOIN ROOM</b>, then scans the QR with camera, or pastes the text code.</p>',
  '<p style="margin:0 0 10px"><b style="color:var(--acchi,#7c8cc7)">STEP 4 — GUEST SENDS ANSWER</b><br>The guest gets an <b>answer code</b>. Send it back to the host (copy/paste via chat, show QR, etc).</p>',
  '<p style="margin:0 0 10px"><b style="color:var(--acchi,#7c8cc7)">STEP 5 — HOST CONNECTS</b><br>The host pastes the answer code and taps <b>CONNECT ANSWER</b>. Players are now connected!</p>',
  '<p style="margin:0 0 4px"><b style="color:var(--acchi,#7c8cc7)">STEP 6 — PLAY</b><br>Both tap <b>GO TO LOBBY</b>, then host taps <b>START MATCH</b>.</p>',
].join("\n");

/** The list of connected players as `net/lan.ts` built it before the string table. */
function oldPlayersList(
  players: { id: string; username?: string }[],
  myId: string,
  hostId: string,
  colors: string[],
): string {
  if (players.length === 0)
    return '<span style="color:var(--mut);font-size:11px">No players connected yet</span>';
  return players
    .map(function (p, i) {
      const c = colors[i % colors.length];
      const me = p.id === myId;
      const host = p.id === hostId;
      return (
        '<div class="bindrow" style="padding:10px 14px;margin-bottom:8px;border:1px solid var(--line);border-radius:10px;background:var(--chip-bg);border-left:3px solid ' +
        c +
        '">' +
        '<span class="bl" style="display:flex;align-items:center;flex-wrap:wrap;gap:4px;min-width:0">' +
        '<span style="color:' +
        c +
        ";font-weight:700;letter-spacing:.06em;text-shadow:0 0 10px " +
        c +
        '55;">' +
        escapeHtml(p.username || "PLAYER") +
        "</span>" +
        (me
          ? '<span style="color:var(--mut2);font-weight:500;margin-left:6px;font-size:10px;letter-spacing:.12em">(YOU)</span>'
          : "") +
        (host
          ? '<span class="bchip" style="color:var(--gold);border-color:rgba(255,210,63,.5);padding:2px 8px;font-size:10px;letter-spacing:.1em;line-height:1;margin-left:6px">★ HOST</span>'
          : "") +
        '</span><span class="bchips"></span></div>'
      );
    })
    .join("");
}

const ENGLISH_STATUS: Record<LanStatusId, string> = {
  waiting: "WAITING",
  scanHostCode: "SCAN/LOAD HOST CODE",
  creatingRoom: "CREATING ROOM...",
  creatingOffer: "CREATING OFFER...",
  connectionFailed: "CONNECTION FAILED",
  waitingAnswer: "WAITING FOR PLAYER ANSWER",
  offerFailed: "FAILED TO CREATE OFFER",
  offerFirst: "CREATE A NEW OFFER FIRST",
  badAnswerFormat: "INVALID ANSWER FORMAT",
  connectingChannel: "CONNECTING... WAITING FOR DATA CHANNEL",
  badAnswerCode: "INVALID ANSWER CODE: Unknown error",
  generatingAnswer: "GENERATING ANSWER...",
  sendAnswer: "SEND THIS ANSWER BACK TO HOST",
  creatingAnswer: "CREATING ANSWER...",
  badHostCode: "INVALID HOST CODE",
  playerConnected: "PLAYER CONNECTED, WAITING FOR HELLO...",
  waitingHost: "CONNECTED, WAITING FOR HOST DATA...",
  otherVersion: "A PLAYER USES A DIFFERENT VERSION - ASK THEM TO RELOAD",
  playerJoined: 'PLAYER JOINED - CLICK "ADD LAN PLAYER" FOR MORE',
  qrMissing: "QR LIBRARY MISSING",
  emptyCode: "EMPTY CODE",
  openFirst: "OPEN CREATE OR JOIN FIRST",
};

const COLORS = ["#ff5a5f", "#4fc3f7", "#81c784"];
const PLAYERS = [
  { id: "a", username: "ANN" },
  { id: "b", username: "BOB" },
  { id: "c", username: "" },
  { id: "d", username: "DAN" },
];

describe("the words of the LAN screens", () => {
  it("writes the English the code wrote before", () => {
    for (const [id, english] of Object.entries(ENGLISH_STATUS) as [LanStatusId, string][]) {
      expect(lanStatusText(id), id).toBe(english);
    }
    expect(lanStatusText("badAnswerCode", "Failed to parse SDP")).toBe(
      "INVALID ANSWER CODE: Failed to parse SDP",
    );
    expect(lanHelpHtml()).toBe(OLD_HELP);
    expect(lanNoPlayersHtml()).toBe(oldPlayersList([], "a", "a", COLORS));
    for (const [me, host] of [
      ["a", "a"],
      ["b", "a"],
      ["z", "d"],
    ] as const) {
      expect(lanPlayersListHtml(PLAYERS, me, host, COLORS), me + host).toBe(
        oldPlayersList(PLAYERS, me, host, COLORS),
      );
    }
    expect(lanPlayersListHtml([], "a", "a", COLORS)).toBe(oldPlayersList([], "a", "a", COLORS));
    expect(lanLeaveConfirmHtml()).toBe(
      "Leave this LAN room?<br>Connected players will be disconnected.",
    );
    expect(lanLibsMissingHtml()).toBe(
      "LAN QR libraries are missing. Please paste the full contents of qrcode.min.js and jsQR.min.js into TetriZZ.html.",
    );
    expect(lanCameraUnavailableHtml()).toBe(
      "Camera not available. Use READ FROM FILE or paste the code.",
    );
    expect(lanNoQrHtml()).toBe("No QR code found in that image.");
    expect(lanImageUnreadableHtml()).toBe("Could not read that image.");
    expect(lanQrTooLargeText()).toBe("QR too large. Copy the long code.");
    expect(lanShareTitle()).toBe("TetriZZ LAN Code");
    expect(lanAddPlayersTip()).toBe("Add LAN players");
    expect(lanCameraPromptHtml()).toContain(">POINT CAMERA AT QR CODE</div>");
    expect(messages[LAN_TITLE_KEY]).toBe("LAN");
    expect(messages[ONLINE_TITLE_KEY]).toBe("ONLINE");
  });

  it("escapes a player's name and an error text", () => {
    const hostile = '<img src=x onerror="1">&';
    const list = lanPlayersListHtml([{ id: "a", username: hostile }], "a", "a", COLORS);
    expect(list).not.toContain("<img");
    expect(list).toContain("&lt;img");
    // the status line is set with textContent, so the browser's own text is not markup
    expect(lanStatusText("badAnswerCode", hostile)).toContain(hostile);
  });

  it("names the buttons in the help the way the buttons are named", () => {
    useMessagesForTest({
      ...pseudoTable(),
      "online.createRoom": "ALPHA",
      "online.joinRoom": "BRAVO",
      "lan.connectAnswer": "CHARLIE",
      "lan.goLobby": "DELTA",
      "versus.startMatch": "ECHO",
      "lan.addPlayer": "FOXTROT",
    });
    const help = lanHelpHtml();
    for (const name of ["ALPHA", "BRAVO", "CHARLIE", "DELTA", "ECHO"]) {
      expect(help, name).toContain("<b>" + name + "</b>");
    }
    expect(lanStatusText("playerJoined")).toContain('"FOXTROT"');
  });

  it("changes every one of these texts in the pseudo language and comes back", () => {
    useMessagesForTest(pseudoTable());
    for (const [id, english] of Object.entries(ENGLISH_STATUS) as [LanStatusId, string][]) {
      expect(lanStatusText(id), id).not.toBe(english);
      expect(lanStatusText(id), id).toMatch(/\[.*\]/);
    }
    // the browser's error text is not ours: it stays as it is
    expect(lanStatusText("badAnswerCode", "Failed to parse SDP")).toContain("Failed to parse SDP");
    const help = lanHelpHtml();
    expect(help).not.toContain("STEP ");
    expect(help).not.toContain("same WiFi");
    expect(help).not.toContain("Hotspot");
    const changed = [
      lanLeaveConfirmHtml(),
      lanLibsMissingHtml(),
      lanCameraUnavailableHtml(),
      lanNoQrHtml(),
      lanImageUnreadableHtml(),
      lanQrTooLargeText(),
      lanShareTitle(),
      lanAddPlayersTip(),
      lanCameraPromptHtml(),
      lanNoPlayersHtml(),
    ];
    const english = [
      "Leave this LAN room?",
      "LAN QR libraries are missing",
      "Use READ FROM FILE",
      "No QR code found",
      "Could not read that image",
      "QR too large",
      "TetriZZ LAN Code",
      "Add LAN players",
      "POINT CAMERA AT QR CODE</div>",
      "No players connected yet",
    ];
    changed.forEach((text, i) => expect(text, english[i]).not.toContain(english[i] ?? "?"));
    const list = lanPlayersListHtml(PLAYERS, "a", "b", COLORS);
    expect(list).not.toContain("(YOU)");
    expect(list).not.toContain("★ HOST");
    // a name is a name: it stays
    expect(list).toContain("ANN");
    expect(lanPlayersListHtml([{ id: "x" }], "q", "q", COLORS)).not.toContain(">PLAYER<");

    useMessagesForTest(null);
    expect(lanStatusText("emptyCode")).toBe("EMPTY CODE");
    expect(lanHelpHtml()).toBe(OLD_HELP);
  });

  it("holds none of the old English in net/lan.ts", () => {
    const code = readFileSync(resolve(web, "net/lan.ts"), "utf8");
    const old = [
      "LAN QR libraries are missing",
      "ADD LAN PLAYER",
      "HOST LAN ROOM",
      "JOIN LAN ROOM",
      "GET PLAYER ANSWER",
      "GET HOST CODE",
      "CONNECT ANSWER",
      "Leave this LAN room?",
      "No players connected yet",
      "(YOU)",
      "★ HOST",
      "Add LAN players",
      "POINT CAMERA AT QR CODE",
      "Camera not available",
      "No QR code found",
      "Could not read that image",
      "QR too large",
      "TetriZZ LAN Code",
      "CREATING OFFER",
      "WAITING FOR PLAYER ANSWER",
      "INVALID ANSWER",
      "INVALID HOST CODE",
      "PLAYER JOINED",
      "EMPTY CODE",
      "Unknown error",
      'name: p ? p.username : "PLAYER"',
      "ROOM PASSWORD",
      "lanBoxByLabel",
    ];
    for (const text of old) expect(code.includes(text), text).toBe(false);
    expect(code).not.toMatch(/\|\| "PLAYER"/);
  });

  it("keeps the words out of the LAN screen's template and names only keys the table has", () => {
    const code = readFileSync(resolve(web, "net/lan.ts"), "utf8");
    const template = /screen\.innerHTML = `([\s\S]*?)`;/.exec(code)?.[1] ?? "";
    expect(template.length).toBeGreaterThan(1500);
    const words = [...template.matchAll(/>([^<>]*[A-Za-z]{2,}[^<>]*)</g)].map((m) => m[1] ?? "");
    expect(words).toEqual([]);
    expect(template).not.toMatch(/(?:title|aria-label|placeholder)="[^"]*[a-z]{3,}/);
    const keys = new Set<string>();
    for (const m of code.matchAll(/data-i18n(?:-attr)?="([^"]+)"/g)) {
      for (const part of (m[1] ?? "").split(";"))
        keys.add(part.includes(":") ? (part.split(":")[1] ?? "") : part);
    }
    for (const m of code.matchAll(
      /"((?:lan|lanStatus|online|common|confirm|multiplayer)\.[A-Za-z0-9.]+)"/g,
    )) {
      keys.add(m[1] ?? "");
    }
    expect(keys.size).toBeGreaterThan(25);
    for (const key of keys) expect(Object.keys(messages), key).toContain(key);
  });
});
