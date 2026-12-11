import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PublicRoomInfo } from "@tetrizz/protocol";
import { pseudoMessage } from "../../apps/web/src/core/i18n";
import { messages } from "../../apps/web/src/i18n/locales/en";
import { useMessagesForTest } from "../../apps/web/src/i18n";
import {
  allReadyHtml,
  changePasswordPromptHtml,
  couldNotJoinHtml,
  defaultPlayerName,
  forcedLeaveText,
  hostFallbackName,
  joinPasswordPromptHtml,
  kickConfirmHtml,
  kickedBannerText,
  leftBannerText,
  matchInProgressHtml,
  needTwoHtml,
  nowHostText,
  playerRowLabels,
  playersHeadingHtml,
  reconnectCouldNotReachHtml,
  reconnectNotFoundHtml,
  reconnectProtectedHtml,
  reconnectRoomPrefixHtml,
  reconnectSubHtml,
  spectatorsHeadingHtml,
  transferConfirmHtml,
  versionMismatchHtml,
  visibilityNoteText,
  visibilityText,
  wrongPasswordForHtml,
} from "../../apps/web/src/net/online-labels";
import { renderRoomList } from "../../apps/web/src/net/public-rooms";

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

const room = (over: Partial<PublicRoomInfo> = {}): PublicRoomInfo => ({
  code: "ABC123",
  host: "Ann",
  players: 2,
  spectators: 0,
  mode: "battle",
  locked: false,
  ...over,
});

describe("the words of the Online screens", () => {
  it("writes the English the code wrote before", () => {
    expect(visibilityText("private")).toBe("PRIVATE");
    expect(visibilityText("public")).toBe("PUBLIC");
    expect(visibilityNoteText("private")).toBe("Only players with the room code can join.");
    expect(visibilityNoteText("public")).toBe(
      "Listed under Public Rooms for everyone. You can still set a password.",
    );
    expect(defaultPlayerName()).toBe("PLAYER");
    expect(hostFallbackName()).toBe("HOST");
    expect(leftBannerText("Ann")).toBe("Ann LEFT");
    expect(leftBannerText()).toBe("LEFT");
    expect(kickedBannerText()).toBe("KICKED");
    expect(transferConfirmHtml("Ann")).toBe("Make <b>Ann</b> the new <b>HOST</b>?");
    expect(kickConfirmHtml("Ann")).toBe("Kick <b>Ann</b> from the room?");
    expect(messages["online.copied"]).toBe("COPIED ✓");
    expect(messages["online.shareText"].replace("{code}", "ABC123")).toBe("Join my room ABC123");
  });

  it("writes the room list rows and notes as before", () => {
    expect(renderRoomList({ kind: "loading" })).toEqual({
      count: "",
      html: '<div class="pr-empty">LOADING…</div>',
    });
    expect(renderRoomList({ kind: "failed" }).html).toContain(
      "Could not load the room list. Trying again soon.",
    );
    const none = renderRoomList({ kind: "ok", rooms: [], total: 0 });
    expect(none.count).toBe("NONE OPEN");
    expect(none.html).toContain("No public rooms right now. Create one and set it to PUBLIC.");
    const some = renderRoomList({
      kind: "ok",
      rooms: [room({ spectators: 3, locked: true }), room({ code: "ZZZ999", players: 4 })],
      total: 5,
    });
    expect(some.count).toBe("5 OPEN");
    expect(some.html).toContain("3 WATCHING");
    expect(some.html).toContain('title="Players seated"');
    expect(some.html).toContain('aria-label="Password needed"');
    expect(some.html).toContain(">JOIN</button>");
    expect(some.html).toContain(">WATCH</button>");
    expect(some.html).toContain("+ 3 more not shown");
  });

  it("escapes a name and keeps a hostile value out of the markup", () => {
    const hostile = '<img src=x onerror="1">&';
    expect(transferConfirmHtml(hostile)).not.toContain("<img");
    expect(kickConfirmHtml(hostile)).not.toContain("<img");
    // a banner is drawn on a canvas, so the name is written as it is
    expect(leftBannerText("A&B")).toBe("A&B LEFT");
    const rows = renderRoomList({
      kind: "ok",
      rooms: [room({ host: hostile, code: 'X"Y' })],
      total: 1,
    });
    expect(rows.html).not.toContain("<img");
    expect(rows.html).not.toContain('"Y"');
  });

  it("changes every one of these texts in the pseudo language and comes back", () => {
    useMessagesForTest(pseudoTable());
    const changed = [
      visibilityText("private"),
      visibilityText("public"),
      visibilityNoteText("private"),
      visibilityNoteText("public"),
      defaultPlayerName(),
      hostFallbackName(),
      leftBannerText("Ann"),
      leftBannerText(),
      kickedBannerText(),
      transferConfirmHtml("Ann"),
      kickConfirmHtml("Ann"),
    ];
    const english = [
      "PRIVATE",
      "PUBLIC",
      "Only players with the room code can join.",
      "Listed under Public Rooms for everyone. You can still set a password.",
      "PLAYER",
      "HOST",
      "Ann LEFT",
      "LEFT",
      "KICKED",
      "Make <b>Ann</b> the new <b>HOST</b>?",
      "Kick <b>Ann</b> from the room?",
    ];
    changed.forEach((text, i) => expect(text, english[i]).not.toBe(english[i]));
    // the name is a name: it stays
    expect(leftBannerText("Ann")).toContain("Ann");
    expect(kickConfirmHtml("Ann")).toContain("Ann");

    const list = renderRoomList({
      kind: "ok",
      rooms: [room({ spectators: 3, locked: true })],
      total: 4,
    });
    expect(list.count).not.toBe("4 OPEN");
    expect(list.html).not.toContain("WATCHING");
    expect(list.html).not.toContain(">JOIN<");
    expect(list.html).not.toContain("Players seated");
    expect(list.html).not.toContain("Password needed");
    expect(list.html).not.toContain("more not shown");
    expect(renderRoomList({ kind: "loading" }).html).not.toContain("LOADING");
    expect(renderRoomList({ kind: "failed" }).html).not.toContain("Could not load");

    useMessagesForTest(null);
    expect(visibilityText("public")).toBe("PUBLIC");
    expect(leftBannerText("Ann")).toBe("Ann LEFT");
  });

  it("holds none of the old English in the files that moved", () => {
    const files: Record<string, string[]> = {
      "net/public-rooms.ts": [
        "LOADING…",
        "NONE OPEN",
        "Players seated",
        "Password needed",
        "not shown",
        "WATCHING",
      ],
      "boot/36-public-rooms.ts": ["Only players with the room code", "Listed under Public Rooms"],
      "boot/34-online-sync.ts": [
        "Leave this room and return to menu?",
        "Stop watching and return",
        "TO LOBBY",
        "COPIED ✓",
        "Join my room",
        "the new <b>HOST</b>",
        "from the room?",
        '"KICKED"',
        '"TRANSFER"',
      ],
      "net/online-sync.ts": ['"LEFT"', '" LEFT"', '"HOST"'],
      "net/online-session.ts": ['" LEFT"'],
      "net/relay.ts": ['" LEFT"', '"KICKED"'],
      "net/lan.ts": ['lanSetScreenTitle("ONLINE")'],
    };
    for (const [file, old] of Object.entries(files)) {
      const code = readFileSync(resolve(web, file), "utf8");
      for (const text of old) expect(code.includes(text), `${file}: ${text}`).toBe(false);
    }
    // the Online template carries marks, not words (the code-driven starting values included)
    const screens = readFileSync(resolve(web, "boot/18-screens.ts"), "utf8");
    const template = /ONLINE_LOBBY_INNER = `([\s\S]*?)`;/.exec(screens)?.[1] ?? "";
    expect(template.length).toBeGreaterThan(1000);
    const words = [...template.matchAll(/>([^<>]*[A-Za-z]{2,}[^<>]*)</g)]
      .map((m) => m[1] ?? "")
      .filter((w) => !w.includes("${"));
    expect(words).toEqual([]);
    expect(template).not.toMatch(/(?:title|aria-label|placeholder)="[^"]*[a-z]{3,}/);
  });

  it("keeps the toggles' state in a class, not in their text", () => {
    const lobby = readFileSync(resolve(web, "net/online-lobby.ts"), "utf8");
    expect(lobby).not.toContain('textContent === "PUBLIC"');
    expect(lobby).not.toContain('textContent === "ON"');
    const sync = readFileSync(resolve(web, "boot/34-online-sync.ts"), "utf8");
    expect(sync).not.toContain('textContent === "OFF"');
    const rooms = readFileSync(resolve(web, "boot/36-public-rooms.ts"), "utf8");
    expect(rooms).not.toContain('textContent === "PRIVATE"');
  });
});

describe("the words of the Online lobby code", () => {
  const roomStyle = 'style="color:var(--acchi);letter-spacing:.2em"';

  it("writes the English the code wrote before", () => {
    expect(forcedLeaveText("closed")).toBe("The room was closed.");
    expect(forcedLeaveText("kicked")).toBe("You were kicked from the room.");
    expect(forcedLeaveText("expired")).toBe("The room was closed (expired or empty).");
    expect(forcedLeaveText("hostClosed")).toBe("The host closed the room.");
    expect(forcedLeaveText("lost")).toBe("Connection to the room was lost.");
    expect(nowHostText()).toBe("You are now the HOST");
    expect(joinPasswordPromptHtml("ABCDEF", false)).toBe(
      'Room <b>ABCDEF</b> is protected.<br><input id="cfPwd" aria-label="Room password" type="password" maxlength="16" class="tp-name" style="margin-top:10px;text-align:center;letter-spacing:2px" placeholder="PASSWORD">',
    );
    expect(joinPasswordPromptHtml("ABCDEF", true)).toContain(
      '<b style="color:#f5546b">Wrong password!</b><br>Room <b>ABCDEF</b>',
    );
    expect(changePasswordPromptHtml("SECRET")).toBe(
      'Set a new room password.<br>Leave empty to <b>remove</b> it.<br><input id="cfNewPwd" aria-label="New room password" type="text" maxlength="16" class="tp-name" style="margin-top:10px;text-align:center;letter-spacing:2px" placeholder="PASSWORD" value="SECRET">',
    );
    expect(wrongPasswordForHtml("ABCDEF")).toBe("Wrong password for room <b>ABCDEF</b>");
    expect(couldNotJoinHtml("ABCDEF")).toBe("Could not join room <b>ABCDEF</b>.");
    expect(versionMismatchHtml("ABCDEF")).toBe(
      "Room <b>ABCDEF</b> runs a different version of TetriZZ.<br>TetriZZ is looking for a newer version and reloads by itself when it finds one. Then try again.",
    );
    expect(reconnectRoomPrefixHtml("ABCDEF")).toBe(`ROOM <b ${roomStyle}>ABCDEF</b><br>`);
    expect(reconnectNotFoundHtml("ABCDEF")).toBe(`Room <b ${roomStyle}>ABCDEF</b> was not found.`);
    expect(reconnectProtectedHtml("ABCDEF")).toBe(`Room <b ${roomStyle}>ABCDEF</b> is protected.`);
    expect(reconnectCouldNotReachHtml("ABCDEF")).toBe(
      `Could not reach room <b ${roomStyle}>ABCDEF</b>.<br>It may be closed, or the others need a moment.`,
    );
    expect(reconnectSubHtml("restoring")).toBe("Restoring your match — please wait.");
    expect(reconnectSubHtml("tryingAgain")).toBe("Trying again — restoring your match…");
    expect(reconnectSubHtml("waitingState")).toBe("Waiting for the match state…");
    expect(reconnectSubHtml("connectionLost")).toBe("Connection lost — trying to get back in…");
    expect(reconnectSubHtml("tryingRelay")).toBe(
      "Room not found on the main server — trying the fallback relay…",
    );
    expect(needTwoHtml()).toBe("Need at least <b>2 players</b> to start the match.");
    expect(allReadyHtml(["Ann", "Bo"])).toBe(
      "All players must be <b>READY</b> to start.<br>Waiting for: <b>Ann, Bo</b>",
    );
    expect(playersHeadingHtml(2, 4)).toBe("PLAYERS (2/4)");
    expect(spectatorsHeadingHtml(0)).toBe("SPECTATORS (0)");
    expect(matchInProgressHtml()).toContain("⚡ MATCH IN PROGRESS");
    expect(matchInProgressHtml()).toContain(
      "A game is currently being played.<br>You can watch it live as a spectator.",
    );
    expect(matchInProgressHtml()).toContain(">▶ WATCH MATCH</button>");
    expect(playerRowLabels()).toEqual({
      you: "(YOU)",
      hostChip: "★ HOST",
      inGame: "IN GAME",
      ready: "READY",
      readyOn: "✓ READY",
      notReady: "NOT READY",
      transferTip: "Transfer host",
      kickTip: "Kick player",
      reconnectingTip: "Reconnecting…",
      disconnectedTip: "Disconnected",
      noSpectators: "No spectators",
    });
  });

  it("escapes a room code, a player name and a password", () => {
    expect(joinPasswordPromptHtml('<i>"', false)).not.toContain("<i>");
    expect(reconnectRoomPrefixHtml("<i>")).not.toContain("<i>");
    expect(reconnectNotFoundHtml("<i>")).not.toContain("<i>");
    expect(allReadyHtml(["<img src=x onerror=alert(1)>"])).not.toContain("<img");
    const field = changePasswordPromptHtml('A" onfocus="x');
    expect(field).toContain('value="A&quot; onfocus=&quot;x"');
    expect(field).not.toContain('onfocus="x"');
  });

  it("changes every one of these texts in the pseudo language and comes back", () => {
    useMessagesForTest(pseudoTable());
    const texts = [
      forcedLeaveText("closed"),
      forcedLeaveText("kicked"),
      forcedLeaveText("expired"),
      forcedLeaveText("hostClosed"),
      forcedLeaveText("lost"),
      nowHostText(),
      joinPasswordPromptHtml("ABCDEF", true),
      changePasswordPromptHtml(""),
      wrongPasswordForHtml("ABCDEF"),
      couldNotJoinHtml("ABCDEF"),
      versionMismatchHtml("ABCDEF"),
      reconnectRoomPrefixHtml("ABCDEF"),
      reconnectNotFoundHtml("ABCDEF"),
      reconnectProtectedHtml("ABCDEF"),
      reconnectCouldNotReachHtml("ABCDEF"),
      reconnectSubHtml("restoring"),
      reconnectSubHtml("tryingAgain"),
      reconnectSubHtml("waitingState"),
      reconnectSubHtml("connectionLost"),
      reconnectSubHtml("tryingRelay"),
      needTwoHtml(),
      allReadyHtml(["Ann"]),
      playersHeadingHtml(2, 4),
      spectatorsHeadingHtml(1),
      matchInProgressHtml(),
      ...Object.values(playerRowLabels()),
    ];
    const old = [
      "was closed",
      "kicked",
      "expired",
      "host closed",
      "connection to the room was lost",
      "now the HOST",
      "Wrong password!",
      "Leave empty",
      "Wrong password for room",
      "Could not join room",
      "different version",
      "ROOM",
      "was not found",
      "is protected",
      "Could not reach room",
      "Restoring your match",
      "Trying again",
      "Waiting for the match state",
      "Connection lost",
      "fallback relay",
      "Need at least",
      "must be",
      "PLAYERS (",
      "SPECTATORS (",
      "MATCH IN PROGRESS",
      "(YOU)",
      "★ HOST",
      "IN GAME",
      "READY",
      "✓ READY",
      "NOT READY",
      "Transfer host",
      "Kick player",
      "Reconnecting…",
      "Disconnected",
      "No spectators",
    ];
    for (const word of old) {
      const hit = texts.filter((text) => text.toLowerCase().includes(word.toLowerCase()));
      // the English word may live on only inside a name, a code, a tag or a style value
      for (const text of hit) {
        const bare = text.replace(/<[^>]*>/g, "").toLowerCase();
        expect(bare.includes(word.toLowerCase()), word).toBe(false);
      }
    }
    // the room code is a code: it stays
    expect(reconnectNotFoundHtml("ABCDEF")).toContain("ABCDEF");
    expect(allReadyHtml(["Ann"])).toContain("Ann");
    // and a count keeps its numbers
    expect(playersHeadingHtml(2, 4)).toContain("2/4");

    useMessagesForTest(null);
    expect(forcedLeaveText("kicked")).toBe("You were kicked from the room.");
    expect(playersHeadingHtml(1, 4)).toBe("PLAYERS (1/4)");
  });

  it("holds none of the old English in the files that moved", () => {
    const files: Record<string, string[]> = {
      "net/online-lobby.ts": [
        "Please wait before",
        "CREATING ROOM",
        "JOINING ROOM",
        "Failed to create the room",
        "Enter a room code first",
        "Room not found",
        "Could not reach any server",
        "Wrong password",
        "runs a different version",
        "RECONNECT FAILED",
        "was not found",
        "probably closed",
        "PASSWORD REQUIRED",
        "Enter the password to rejoin",
        "Restoring your match",
        "Trying again",
        "Waiting for the match state",
        "Could not reach room",
        "The others may still",
        "Online play is not available",
        "Set a new room password",
        "Password updated",
        "Password removed",
        "You are now the HOST",
        "MATCH IN PROGRESS",
        "WATCH MATCH",
        "START MATCH",
        "Transfer host",
        "Kick player",
        "No spectators",
        "SPECTATORS (",
        "PLAYERS (",
        "NOT READY",
        "IN GAME",
        "(YOU)",
        "★ HOST",
        "Still reconnecting",
        "already in progress",
        "Need at least",
        "must be <b>READY",
        "Player slots full",
        "WATCHING",
        '"NONE"',
        '"PLAYER"',
        "RECONNECT_NOTE_CANCEL",
      ],
      "net/online-sync.ts": ["The room was closed", "You are now the HOST"],
      "net/relay.ts": ["You were kicked", "The room was closed", "You are now the HOST"],
      "net/backends/supabase-channel.ts": [
        "You were kicked",
        "expired or empty",
        "You are now the HOST",
      ],
      "net/net-handlers.ts": ["The host closed the room"],
      "boot/30-online-session.ts": ["Connection to the room was lost"],
      "boot/35-replay.ts": ["Restoring your match", "Connection lost"],
    };
    for (const [file, old] of Object.entries(files)) {
      const code = readFileSync(resolve(web, file), "utf8");
      for (const text of old) expect(code.includes(text), `${file}: ${text}`).toBe(false);
    }
  });

  it("redraws the room's lists when the language changes", () => {
    const lobby = readFileSync(resolve(web, "net/online-lobby.ts"), "utf8");
    const sig = /const _rlSig = \[([\s\S]*?)\]\.join/.exec(lobby)?.[1] ?? "";
    expect(sig).toContain("currentLocale()");
  });
});
