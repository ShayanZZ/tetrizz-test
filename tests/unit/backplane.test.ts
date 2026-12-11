import { describe, expect, it } from "vitest";
import { backplaneContract, listing } from "../helpers/backplane-contract";
import { fromWire, helloFor, toWire } from "../helpers/identity";
import {
  after,
  createMemoryBackplane,
  createReferenceServer,
  isPromise,
  publicListingOf,
  type Backplane,
  type MaybeAsync,
  type ServerLink,
  type ServerToClient,
} from "@tetrizz/protocol";

/**
 * Answers like a backplane that lives on another machine: every call returns a promise. While
 * `hold()` is on, calls wait (and run, in the order they were made) when `release()` is called.
 */
function delayed(inner: Backplane) {
  const waiting: Array<() => void> = [];
  let held = false;
  const later = <T>(run: () => MaybeAsync<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const go = (): void => {
        try {
          resolve(run());
        } catch (error) {
          reject(error);
        }
      };
      if (held) waiting.push(go);
      else queueMicrotask(go);
    });
  const backplane: Backplane = {
    podId: inner.podId,
    claimRoom: (l) => later(() => inner.claimRoom(l)),
    updateRoom: (l) => later(() => inner.updateRoom(l)),
    releaseRoom: (code, owner) => later(() => inner.releaseRoom(code, owner)),
    findRoom: (code) => later(() => inner.findRoom(code)),
    publicRooms: (limit) => later(() => inner.publicRooms(limit)),
  };
  return {
    backplane,
    hold: () => {
      held = true;
    },
    release: () => {
      held = false;
      for (const go of waiting.splice(0)) go();
    },
  };
}

/** Lets every promise that can settle without outside help settle. */
const flush = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await new Promise<void>((resolve) => setTimeout(resolve, 0));
};

describe("after", () => {
  it("runs at once for a plain value and later for a promise", async () => {
    const seen: number[] = [];
    expect(after(1, (n) => n + 1)).toBe(2);
    const result = after(Promise.resolve(1), (n) => {
      seen.push(n);
      return n + 1;
    });
    expect(isPromise(result)).toBe(true);
    expect(seen).toEqual([]);
    expect(await result).toBe(2);
    expect(seen).toEqual([1]);
  });
});

describe("publicListingOf", () => {
  it("keeps public rooms with someone in them, newest first, and counts all of them", () => {
    const all = [
      listing("OLD", { createdAt: 1 }),
      listing("NEW", { createdAt: 9 }),
      listing("TIE1", { createdAt: 5 }),
      listing("TIE2", { createdAt: 5 }),
      listing("PRIV", { visibility: "private", createdAt: 10 }),
      listing("HELD", { present: false, createdAt: 11 }),
    ];
    const { rooms, total } = publicListingOf(all, 3);
    expect(rooms.map((r) => r.code)).toEqual(["NEW", "TIE1", "TIE2"]);
    expect(total).toBe(4);
    expect(publicListingOf(all, 0).rooms).toEqual([]);
  });
});

const implementations: Array<[string, () => Backplane]> = [
  ["memory", () => createMemoryBackplane("pod-a")],
  [
    "delayed (every call answers with a promise)",
    () => delayed(createMemoryBackplane("pod-a")).backplane,
  ],
];

for (const [name, make] of implementations) backplaneContract(name, make);

interface Page {
  link: ServerLink;
  inbox: ServerToClient[];
  closed: boolean;
  say(message: object): void;
  all<T extends ServerToClient["t"]>(t: T): Array<Extract<ServerToClient, { t: T }>>;
}

function connect(server: ReturnType<typeof createReferenceServer>, name: string): Page {
  const page: Page = {
    inbox: [],
    closed: false,
    link: undefined as unknown as ServerLink,
    say: (message) => page.link.receive(JSON.stringify(toWire(message))),
    all: (t) => page.inbox.filter((m) => m.t === t) as never,
  };
  page.link = server.connect(
    (text) => page.inbox.push(JSON.parse(fromWire(text))),
    () => {
      page.closed = true;
    },
  );
  page.say(helloFor(name));
  return page;
}

const create = (page: Page, room: string, over: object = {}, rid = 1): void =>
  page.say({
    t: "create",
    rid,
    room,
    name: "NAME",
    settings: { submode: "battle" },
    password: "",
    visibility: "public",
    ...over,
  });

describe("the room model on an asynchronous backplane", () => {
  it("answers a create when the directory has answered, and keeps later frames behind it", async () => {
    const inner = createMemoryBackplane("pod-a");
    const slow = delayed(inner);
    slow.hold();
    const server = createReferenceServer({ backplane: slow.backplane, listCooldownMs: 0 });
    const ana = connect(server, "ANA");
    create(ana, "ABCD");
    ana.say({ t: "list", rid: 2 });
    await flush();
    expect(ana.all("created")).toEqual([]);
    expect(ana.all("rooms")).toEqual([]);
    slow.release();
    await flush();
    expect(ana.all("created")).toHaveLength(1);
    // The list was asked after the create, so it sees the room the create made.
    expect(ana.all("rooms")[0]?.rooms.map((r) => r.code)).toEqual(["ABCD"]);
    expect(ana.inbox.findIndex((m) => m.t === "created")).toBeLessThan(
      ana.inbox.findIndex((m) => m.t === "rooms"),
    );
  });

  it("lets exactly one of two simultaneous creates of one code win", async () => {
    const slow = delayed(createMemoryBackplane("pod-a"));
    slow.hold();
    const server = createReferenceServer({ backplane: slow.backplane });
    const ana = connect(server, "ANA");
    const ben = connect(server, "BEN");
    create(ana, "SAME");
    create(ben, "SAME");
    slow.release();
    await flush();
    const wins = [ana, ben].filter((p) => p.all("created").length === 1);
    const losses = [ana, ben].filter((p) => p.all("refused").some((r) => r.reason === "exists"));
    expect(wins).toHaveLength(1);
    expect(losses).toHaveLength(1);
    expect(server.roomCount()).toBe(1);
  });

  it("does not keep a code for a page that left while the directory was answering", async () => {
    const inner = createMemoryBackplane("pod-a");
    const slow = delayed(inner);
    slow.hold();
    const server = createReferenceServer({ backplane: slow.backplane });
    const ana = connect(server, "ANA");
    create(ana, "GONE");
    ana.link.close();
    slow.release();
    await flush();
    expect(await inner.findRoom("GONE")).toBeNull();
    expect(server.roomCount()).toBe(0);
    const ben = connect(server, "BEN");
    create(ben, "GONE");
    await flush();
    expect(ben.all("created")).toHaveLength(1);
  });

  it("answers busy, and reports the error, when the directory fails", async () => {
    const inner = createMemoryBackplane("pod-a");
    const errors: string[] = [];
    const broken: Backplane = {
      ...inner,
      claimRoom: () => Promise.reject(new Error("down")),
      publicRooms: () => {
        throw new Error("down too");
      },
    };
    const server = createReferenceServer({
      backplane: broken,
      listCooldownMs: 0,
      onBackplaneError: (_error, what) => errors.push(what),
    });
    const ana = connect(server, "ANA");
    create(ana, "ABCD", {}, 5);
    await flush();
    expect(ana.all("refused")).toEqual([{ t: "refused", rid: 5, reason: "busy" }]);
    expect(server.roomCount()).toBe(0);
    ana.say({ t: "list", rid: 6 });
    await flush();
    expect(ana.all("refused").at(-1)).toEqual({ t: "refused", rid: 6, reason: "busy" });
    expect(errors).toEqual(["claimRoom", "publicRooms"]);
    // A page whose request failed is not stuck: its next frame is handled.
    create(ana, "WXYZ", {}, 7);
    await flush();
    expect(ana.all("refused").at(-1)).toEqual({ t: "refused", rid: 7, reason: "busy" });
  });

  it("reports a failed directory update without bothering the page", async () => {
    const inner = createMemoryBackplane("pod-a");
    const errors: string[] = [];
    const server = createReferenceServer({
      backplane: { ...inner, updateRoom: () => Promise.reject(new Error("down")) },
      onBackplaneError: (_error, what) => errors.push(what),
    });
    const ana = connect(server, "ANA");
    create(ana, "ABCD");
    await flush();
    expect(ana.all("created")).toHaveLength(1);
    expect(errors).toContain("updateRoom");
    expect(ana.closed).toBe(false);
  });

  it("cuts off a page that sends far more than a slow directory can take", async () => {
    const slow = delayed(createMemoryBackplane("pod-a"));
    slow.hold();
    const server = createReferenceServer({ backplane: slow.backplane, listCooldownMs: 0 });
    const ana = connect(server, "ANA");
    create(ana, "ABCD");
    for (let i = 0; i < 100; i++) ana.say({ t: "list", rid: 10 + i });
    expect(ana.closed).toBe(true);
    slow.release();
    await flush();
    expect(ana.all("created")).toEqual([]);
  });
});

describe("the directory of the memory backplane follows the rooms", () => {
  it("shows the page the same list as the rooms say, after every kind of change", () => {
    let at = 0;
    let seed = 20261207;
    const random = (n: number): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed % n;
    };
    const timers = new Map<number, { at: number; task: () => void }>();
    let nextTimer = 1;
    const server = createReferenceServer({
      listCooldownMs: 0,
      graceMs: 3000,
      now: () => at,
      later: (task, ms) => {
        const id = nextTimer++;
        timers.set(id, { at: at + ms, task });
        return () => void timers.delete(id);
      },
    });
    const names = ["P0", "P1", "P2", "P3", "P4", "P5"];
    const pages = new Map<string, Page>();
    const codes = ["AAAA", "BBBB", "CCCC"];
    const open = (name: string): Page => {
      const page = connect(server, name);
      pages.set(name, page);
      return page;
    };
    for (const name of names) open(name);
    const watcher = open("WATCH");
    let rid = 100;

    for (let step = 0; step < 400; step++) {
      const name = names[random(names.length)] as string;
      const page = pages.get(name) as Page;
      const code = codes[random(codes.length)] as string;
      switch (random(10)) {
        case 0:
        case 1:
          create(page, code, {
            visibility: random(3) ? "public" : "private",
            password: random(3) ? "" : "pw",
            settings: { submode: ["battle", "sprint", "", 7][random(4)] },
          });
          break;
        case 2:
        case 3:
          page.say({ t: "join", rid: rid++, room: code, name, password: "pw" });
          break;
        case 4:
          page.say({ t: "leave" });
          break;
        case 5:
          page.say({ t: "state", state: { role: random(2) ? "spec" : "player" } });
          break;
        case 6:
          page.say({ t: "host", newHost: names[random(names.length)] });
          break;
        case 7:
          page.say({ t: "kick", target: names[random(names.length)] });
          break;
        case 8:
          page.say({
            t: "settings",
            settings: { submode: ["battle", "zen"][random(2)] },
            password: random(2) ? "" : "pw2",
          });
          break;
        default:
          if (random(2)) {
            page.link.close();
            open(name);
          } else {
            at += 1000 + random(2000);
            for (const [id, timer] of [...timers])
              if (timer.at <= at) {
                timers.delete(id);
                timer.task();
              }
          }
      }
      watcher.say({ t: "list", rid: rid++ });
      const shown = watcher.all("rooms").at(-1);
      const local = server.publicRooms();
      expect(shown?.rooms, `step ${step}`).toEqual(local.rooms);
      expect(shown?.total, `step ${step}`).toBe(local.total);
    }
    // The walk really visited rooms; it is not an empty list compared with an empty list.
    expect(watcher.all("rooms").some((r) => r.rooms.length > 0)).toBe(true);
  });
});
