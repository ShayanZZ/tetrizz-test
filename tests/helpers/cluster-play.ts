/**
 * What the cluster tests share: pages that talk to reference servers, time that only moves when a
 * test moves it, and the random play that is run once on one process and once spread over several.
 * The in-memory cluster (`tests/unit/cluster.test.ts`) and the Redis-backed one
 * (`tests/server/cluster-redis.test.ts`) use the same play, so what the second proves is that a
 * real store changes nothing the first showed.
 */
import { expect } from "vitest";
import {
  createReferenceServer,
  type Backplane,
  type ReferenceServer,
  type ServerLink,
  type ServerToClient,
} from "@tetrizz/protocol";
import { fromWire, helloFor, toWire } from "./identity";

/** Time that only moves when a test moves it, shared by every process of a test. */
export function manualTime() {
  let clock = 1000;
  const timers: Array<{ at: number; task: () => void; live: boolean }> = [];
  return {
    now: () => clock,
    later: (task: () => void, ms: number): (() => void) => {
      const timer = { at: clock + ms, task, live: true };
      timers.push(timer);
      return () => {
        timer.live = false;
      };
    },
    set: (to: number) => {
      clock = to;
    },
    advance: (ms: number) => {
      clock += ms;
      for (const timer of timers.splice(0).sort((a, b) => a.at - b.at)) {
        if (!timer.live) continue;
        if (timer.at <= clock) timer.task();
        else timers.push(timer);
      }
    },
  };
}

export type ManualTime = ReturnType<typeof manualTime>;

export type Frame = ServerToClient | { t: "<closed>" };

export interface Page {
  name: string;
  link: ServerLink;
  /** Everything this player was sent, across reconnects, with a mark where a connection ended. */
  log: Frame[];
  closed: boolean;
  say(message: object): void;
  all<T extends ServerToClient["t"]>(t: T): Array<Extract<ServerToClient, { t: T }>>;
}

export function connect(server: ReferenceServer, name: string, log: Frame[] = []): Page {
  const page: Page = {
    name,
    log,
    closed: false,
    link: undefined as unknown as ServerLink,
    say: (message) => page.link.receive(JSON.stringify(toWire(message))),
    all: (t) => page.log.filter((m) => m.t === t) as never,
  };
  page.link = server.connect(
    (text) => page.log.push(JSON.parse(fromWire(text)) as ServerToClient),
    () => {
      page.closed = true;
      page.log.push({ t: "<closed>" });
    },
  );
  page.say(helloFor(name));
  return page;
}

export const create = (page: Page, room: string, over: object = {}, rid = 1): void =>
  page.say({
    t: "create",
    rid,
    room,
    name: page.name,
    settings: { submode: "battle", seed: 7 },
    password: "",
    visibility: "public",
    ...over,
  });

export const join = (page: Page, room: string, over: object = {}, rid = 2): void =>
  page.say({ t: "join", rid, room, name: page.name, password: "", ...over });

export const last = <T>(items: T[]): T | undefined => items[items.length - 1];

/** Reference servers over one set of backplanes, on the shared manual time. */
export function referenceServers(
  backplanes: Backplane[],
  time: ManualTime,
  extra: { listCooldownMs?: number } = {},
): ReferenceServer[] {
  return backplanes.map((backplane) =>
    createReferenceServer({
      backplane,
      now: time.now,
      later: time.later,
      graceMs: 1000,
      listCooldownMs: 0,
      ...extra,
    }),
  );
}

export const NAMES = ["A", "B", "C", "D", "E", "F"];
export const CODES = ["R1", "R2", "R3"];

function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

export interface PlayFabric {
  servers: ReferenceServer[];
  time: ManualTime;
  /** Resolves when everything that was sent has been delivered and answered. */
  settle(): Promise<void>;
}

/**
 * The same random play for the same seed: creates, joins (with and without a password), leaves,
 * events, roles, host changes, kicks, settings, list requests, dropped connections that come back
 * (at once or after the hold ran out) and the passing of time. Pages are spread over the servers
 * by name; with one server they are all on it.
 */
export async function playRandom(
  seed: number,
  steps: number,
  fabric: PlayFabric,
): Promise<Record<string, Frame[]>> {
  const rnd = random(seed);
  const pick = <T>(items: readonly T[]): T => items[Math.floor(rnd() * items.length)]!;
  const { servers, time, settle } = fabric;
  const pods = servers.length;
  const home = new Map(NAMES.map((name, i) => [name, i % pods]));
  const logs: Record<string, Frame[]> = Object.fromEntries(NAMES.map((n) => [n, []]));
  const pages = new Map<string, Page>();
  for (const name of NAMES) pages.set(name, connect(servers[home.get(name)!]!, name, logs[name]));
  await settle();

  for (let step = 0; step < steps; step++) {
    time.set(1000 + step * 10);
    const name = pick(NAMES);
    const page = pages.get(name)!;
    const rid = step + 1;
    const action = Math.floor(rnd() * 100);
    if (action < 14) {
      create(
        page,
        pick(CODES),
        {
          password: rnd() < 0.3 ? "pw" : "",
          visibility: rnd() < 0.5 ? "public" : "private",
          settings: { submode: pick(["battle", "sprint"]), seed: Math.floor(rnd() * 1e6) },
        },
        rid,
      );
    } else if (action < 42) {
      join(page, pick(CODES), pick([{}, { password: "pw" }, { password: "no" }]), rid);
    } else if (action < 56) {
      page.say({ t: "leave" });
    } else if (action < 68) {
      page.say({ t: "ev", event: "e", payload: step });
    } else if (action < 75) {
      page.say({ t: "state", state: { role: pick(["player", "spec"]), ready: rnd() < 0.5 } });
    } else if (action < 80) {
      page.say({ t: "host", newHost: pick(NAMES) });
    } else if (action < 84) {
      page.say({ t: "kick", target: pick(NAMES) });
    } else if (action < 87) {
      page.say({
        t: "settings",
        settings: { submode: pick(["battle", "sprint"]) },
        ...(rnd() < 0.5 ? { password: pick(["", "pw"]) } : {}),
      });
    } else if (action < 91) {
      page.say({ t: "list", rid });
    } else if (action < 97) {
      // The connection drops, and the player is back (maybe at once, maybe after the hold ran out).
      page.link.close();
      await settle();
      if (rnd() < 0.5) time.advance(1500);
      pages.set(name, connect(servers[home.get(name)!]!, name, logs[name]));
    } else {
      time.advance(pick([300, 900, 1500]));
    }
    await settle();
  }
  return logs;
}

/** The play must really have done things, or two empty runs would agree. */
export function expectPlayDidThings(logs: Record<string, Frame[]>): void {
  const count = (t: string): number =>
    NAMES.reduce((n, name) => n + logs[name]!.filter((f) => f.t === t).length, 0);
  expect(count("created")).toBeGreaterThan(5);
  expect(count("joined")).toBeGreaterThan(12);
  expect(count("roster")).toBeGreaterThan(80);
  expect(count("ev")).toBeGreaterThan(10);
  expect(count("rooms")).toBeGreaterThan(3);
  expect(count("refused")).toBeGreaterThan(5);
  expect(count("<closed>")).toBeGreaterThan(5);
}

/** Every player was shown exactly the same frames in the same order. */
export function expectSamePlay(
  alone: Record<string, Frame[]>,
  spread: Record<string, Frame[]>,
): void {
  for (const name of NAMES) {
    const a = alone[name]!;
    const b = spread[name]!;
    const at = a.findIndex((frame, i) => JSON.stringify(frame) !== JSON.stringify(b[i]));
    if (at !== -1 || a.length !== b.length) {
      const from = Math.max(0, at - 2);
      throw new Error(
        `player ${name} differs at frame ${at} (one process ${a.length} frames, the others ${b.length})\n` +
          `one:   ${JSON.stringify(a.slice(from, from + 4))}\n` +
          `other: ${JSON.stringify(b.slice(from, from + 4))}`,
      );
    }
  }
}
