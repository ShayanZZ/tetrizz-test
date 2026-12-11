import { describe, expect, it } from "vitest";
import type { ListRoomsResult, PublicRoomInfo } from "@tetrizz/protocol";
import {
  createRoomListWatcher,
  modeLabel,
  renderRoomList,
  ROOM_LIST_REFRESH_MS,
  ROOM_LIST_RETRY_MS,
  ROOM_LIST_WATCH_MS,
  type RoomListState,
} from "../../apps/web/src/net/public-rooms";

const room = (over: Partial<PublicRoomInfo> = {}): PublicRoomInfo => ({
  code: "ABCDEF",
  host: "ANA",
  players: 2,
  spectators: 0,
  mode: "battle",
  locked: false,
  ...over,
});

describe("room list rows", () => {
  it("shows the code, host, mode, seats and a join button", () => {
    const { count, html } = renderRoomList({ kind: "ok", rooms: [room()], total: 1 });
    expect(count).toBe("1 OPEN");
    expect(html).toContain("ABCDEF");
    expect(html).toContain("ANA · BATTLE");
    expect(html).toContain(">2/4<");
    expect(html).toContain('data-pubjoin="ABCDEF"');
    expect(html).toContain(">JOIN<");
    expect(html).not.toContain("pr-lock");
  });

  it("marks a locked room and offers WATCH for a full table", () => {
    const { html } = renderRoomList({
      kind: "ok",
      rooms: [room({ locked: true, players: 4, spectators: 2 })],
      total: 1,
    });
    expect(html).toContain("pr-lock");
    expect(html).toContain(">WATCH<");
    expect(html).toContain("2 WATCHING");
  });

  it("escapes everything a server sent", () => {
    const { html } = renderRoomList({
      kind: "ok",
      rooms: [room({ code: '"><img src=x>', host: "<b>ANA</b>", mode: "a<script>" })],
      total: 1,
    });
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>");
    expect(html).not.toContain("<script");
    expect(html).toContain("&lt;b&gt;ANA&lt;/b&gt;");
  });

  it("says when there are none, when it is loading, when it failed and when more exist than are shown", () => {
    expect(renderRoomList({ kind: "ok", rooms: [], total: 0 })).toMatchObject({
      count: "NONE OPEN",
    });
    expect(renderRoomList({ kind: "loading" }).html).toContain("LOADING");
    expect(renderRoomList({ kind: "failed" }).html).toContain("Could not load");
    const many = renderRoomList({ kind: "ok", rooms: [room()], total: 61 });
    expect(many.count).toBe("61 OPEN");
    expect(many.html).toContain("+ 60 more not shown");
  });

  it("reads a mode name as a label", () => {
    expect(modeLabel("battle")).toBe("BATTLE");
    expect(modeLabel("wide")).toBe("4 WIDE");
    expect(modeLabel("wide-4")).toBe("WIDE 4");
    expect(modeLabel("")).toBe("");
  });
});

function harness(initial: { active: boolean } = { active: true }) {
  let now = 0;
  const state = { active: initial.active, answers: [] as ListRoomsResult[] };
  const shown: RoomListState[] = [];
  let loads = 0;
  let releases = 0;
  let wake: (() => void) | null = null;
  let hold = false;
  const watcher = createRoomListWatcher({
    active: () => state.active,
    load: async () => {
      loads++;
      if (hold) await new Promise<void>((resolve) => (wake = resolve));
      return state.answers.shift() ?? { ok: true, rooms: [], total: 0 };
    },
    show: (s) => shown.push(s),
    release: () => void releases++,
    now: () => now,
  });
  return {
    watcher,
    state,
    shown,
    advance: (ms: number) => void (now += ms),
    loads: () => loads,
    releases: () => releases,
    holdLoads: () => void (hold = true),
    finishLoad: () => {
      hold = false;
      wake?.();
    },
  };
}

describe("room list watcher", () => {
  it("asks at once when the screen opens, then every refresh interval", async () => {
    const h = harness();
    h.state.answers.push({ ok: true, rooms: [room()], total: 1 });
    await h.watcher.tick();
    expect(h.loads()).toBe(1);
    expect(h.shown.at(-1)).toMatchObject({ kind: "ok", total: 1 });
    h.advance(ROOM_LIST_REFRESH_MS - 1);
    await h.watcher.tick();
    expect(h.loads()).toBe(1);
    h.advance(1);
    await h.watcher.tick();
    expect(h.loads()).toBe(2);
  });

  it("does nothing while the screen is not open, and lets go of the connection once when it closes", async () => {
    const h = harness({ active: false });
    await h.watcher.tick();
    expect(h.loads()).toBe(0);
    expect(h.releases()).toBe(0);
    h.state.active = true;
    await h.watcher.tick();
    h.state.active = false;
    await h.watcher.tick();
    await h.watcher.tick();
    expect(h.releases()).toBe(1);
    expect(h.loads()).toBe(1);
  });

  it("starts from loading and asks at once on every new visit", async () => {
    const h = harness();
    h.state.answers.push({ ok: true, rooms: [room()], total: 1 });
    await h.watcher.tick();
    h.state.active = false;
    await h.watcher.tick();
    h.state.active = true;
    h.advance(100);
    await h.watcher.tick();
    expect(h.shown.map((s) => s.kind)).toEqual(["loading", "ok", "loading", "ok"]);
    expect(h.loads()).toBe(2);
  });

  it("shows a failure and waits the retry time before asking again", async () => {
    const h = harness();
    h.state.answers.push({ ok: false, reason: "unreachable" });
    await h.watcher.tick();
    expect(h.shown.at(-1)).toEqual({ kind: "failed" });
    h.advance(ROOM_LIST_RETRY_MS - 1);
    await h.watcher.tick();
    expect(h.loads()).toBe(1);
    h.advance(1);
    await h.watcher.tick();
    expect(h.loads()).toBe(2);
  });

  it("keeps the rows when the server says busy and asks again on the next look", async () => {
    const h = harness();
    h.state.answers.push({ ok: true, rooms: [room()], total: 1 }, { ok: false, reason: "busy" });
    await h.watcher.tick();
    h.advance(ROOM_LIST_REFRESH_MS);
    await h.watcher.tick();
    expect(h.shown.at(-1)).toMatchObject({ kind: "ok" });
    h.advance(ROOM_LIST_WATCH_MS);
    await h.watcher.tick();
    expect(h.loads()).toBe(3);
  });

  it("never has two asks out at once", async () => {
    const h = harness();
    h.holdLoads();
    const first = h.watcher.tick();
    await h.watcher.tick();
    await h.watcher.refresh();
    expect(h.loads()).toBe(1);
    h.finishLoad();
    await first;
    expect(h.shown.at(-1)).toMatchObject({ kind: "ok" });
  });

  it("refreshes on request only while the screen is open", async () => {
    const h = harness({ active: false });
    await h.watcher.refresh();
    expect(h.loads()).toBe(0);
    h.state.active = true;
    await h.watcher.tick();
    await h.watcher.refresh();
    expect(h.loads()).toBe(2);
  });
});
