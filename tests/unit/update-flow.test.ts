import { describe, expect, it } from "vitest";
import {
  createUpdateFlow,
  SKIP_WAITING_MESSAGE,
  UPDATE_CALM_POLLS,
  UPDATE_CHECK_GAP_MS,
  UPDATE_NOTICE_MS,
  UPDATE_NOTICE_TEXT,
  UPDATE_POLL_MS,
  UPDATE_TAKEOVER_TIMEOUT_MS,
  type UpdateDeps,
  type UpdateWorker,
} from "../../apps/web/src/core/update-flow";

class FakeWorker implements UpdateWorker {
  state: string;
  sent: unknown[] = [];
  private listeners: Array<() => void> = [];
  constructor(state = "installing") {
    this.state = state;
  }
  postMessage(message: unknown): void {
    this.sent.push(message);
  }
  addEventListener(_type: "statechange", listener: () => void): void {
    this.listeners.push(listener);
  }
  become(state: string): void {
    this.state = state;
    this.listeners.forEach((listener) => listener());
  }
}

/** A manual clock: timers fire only when `advance` moves time past them. */
class Clock {
  now = 1_000_000;
  private next = 1;
  private timers = new Map<number, { at: number; fn: () => void }>();
  set = (fn: () => void, ms: number): number => {
    const id = this.next++;
    this.timers.set(id, { at: this.now + ms, fn });
    return id;
  };
  clear = (id: unknown): void => void this.timers.delete(id as number);
  advance(ms: number): void {
    const end = this.now + ms;
    for (;;) {
      const due = [...this.timers.entries()]
        .filter(([, t]) => t.at <= end)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      this.timers.delete(due[0]);
      this.now = due[1].at;
      due[1].fn();
    }
    this.now = end;
  }
  pending(): number {
    return this.timers.size;
  }
}

function setup(options: { controlled?: boolean; calm?: boolean } = {}) {
  const clock = new Clock();
  const log = {
    reloads: 0,
    notices: [] as string[],
    errors: [] as string[],
    updates: 0,
  };
  const registration = {
    waiting: null as FakeWorker | null,
    installing: null as FakeWorker | null,
    updateError: null as Error | null,
    foundListeners: [] as Array<() => void>,
    update: async () => {
      log.updates++;
      if (registration.updateError) throw registration.updateError;
    },
    addEventListener: (_type: "updatefound", fn: () => void) => {
      registration.foundListeners.push(fn);
    },
    found(worker: FakeWorker) {
      registration.installing = worker;
      registration.foundListeners.forEach((fn) => fn());
    },
  };
  const container = {
    controller: (options.controlled ?? true) ? {} : null,
    changeListeners: [] as Array<() => void>,
    addEventListener: (_type: "controllerchange", fn: () => void) => {
      container.changeListeners.push(fn);
    },
    takeOver() {
      container.changeListeners.forEach((fn) => fn());
    },
  };
  const state = { calm: options.calm ?? true, recent: false };
  const deps: UpdateDeps = {
    registration,
    container,
    isSafe: () => state.calm,
    reloadedRecently: () => state.recent,
    reload: () => void log.reloads++,
    notify: (message) => void log.notices.push(message),
    now: () => clock.now,
    setTimer: clock.set,
    clearTimer: clock.clear,
    onError: (scope) => void log.errors.push(scope),
  };
  const flow = createUpdateFlow(deps);
  flow.start();
  return { flow, clock, log, registration, container, state };
}

/** Walks a downloaded update through the calm-poll wait and the notice. */
const SETTLE = UPDATE_POLL_MS * UPDATE_CALM_POLLS + UPDATE_NOTICE_MS + 50;

function downloaded(s: ReturnType<typeof setup>): FakeWorker {
  const worker = new FakeWorker();
  s.registration.found(worker);
  worker.become("installed");
  s.registration.waiting = worker;
  s.registration.installing = null;
  return worker;
}

describe("update flow: a new version arrives", () => {
  it("downloads in the background, then switches and reloads from the menu", () => {
    const s = setup();
    const worker = downloaded(s);
    expect(s.flow.phase()).toBe("ready");
    expect(s.log.reloads).toBe(0);
    s.clock.advance(SETTLE);
    expect(s.log.notices).toEqual([UPDATE_NOTICE_TEXT]);
    expect(worker.sent).toEqual([SKIP_WAITING_MESSAGE]);
    expect(s.flow.phase()).toBe("applying");
    s.container.takeOver();
    expect(s.log.reloads).toBe(1);
  });

  it("does not switch before the worker has finished downloading", () => {
    const s = setup();
    const worker = new FakeWorker();
    s.registration.found(worker);
    expect(s.flow.phase()).toBe("downloading");
    s.clock.advance(10_000);
    expect(s.log.notices).toEqual([]);
    expect(s.log.reloads).toBe(0);
    worker.become("installed");
    s.registration.waiting = worker;
    expect(s.flow.phase()).toBe("ready");
  });

  it("never switches while the page is busy, however long that lasts", () => {
    const s = setup({ calm: false });
    const worker = downloaded(s);
    s.clock.advance(10 * 60_000);
    expect(worker.sent).toEqual([]);
    expect(s.log.notices).toEqual([]);
    expect(s.log.reloads).toBe(0);
    expect(s.flow.phase()).toBe("ready");
  });

  it("switches shortly after the player is back at the menu", () => {
    const s = setup({ calm: false });
    const worker = downloaded(s);
    s.clock.advance(60_000);
    s.state.calm = true;
    s.clock.advance(SETTLE);
    expect(worker.sent).toEqual([SKIP_WAITING_MESSAGE]);
  });

  it("restarts the calm count when the page turns busy for a moment", () => {
    const s = setup();
    const worker = downloaded(s);
    s.clock.advance(UPDATE_POLL_MS);
    s.state.calm = false;
    s.clock.advance(UPDATE_POLL_MS);
    s.state.calm = true;
    s.clock.advance(UPDATE_POLL_MS);
    expect(s.log.notices).toEqual([]);
    s.clock.advance(UPDATE_POLL_MS + UPDATE_NOTICE_MS + 50);
    expect(worker.sent).toEqual([SKIP_WAITING_MESSAGE]);
  });

  it("backs out when the player starts something while the notice shows", () => {
    const s = setup();
    const worker = downloaded(s);
    s.clock.advance(UPDATE_POLL_MS * UPDATE_CALM_POLLS + 10);
    expect(s.flow.phase()).toBe("applying");
    s.state.calm = false;
    s.clock.advance(UPDATE_NOTICE_MS + 10);
    expect(worker.sent).toEqual([]);
    expect(s.flow.phase()).toBe("ready");
    s.container.takeOver();
    expect(s.log.reloads).toBe(0);
  });

  it("finds an update that was already waiting when the page started", () => {
    const s = setup();
    const worker = new FakeWorker("installed");
    s.registration.waiting = worker;
    const again = createUpdateFlow({
      registration: s.registration,
      container: s.container,
      isSafe: () => true,
      reloadedRecently: () => false,
      reload: () => void s.log.reloads++,
      notify: () => {},
      now: () => s.clock.now,
      setTimer: s.clock.set,
      clearTimer: s.clock.clear,
      onError: () => {},
    });
    again.start();
    expect(again.phase()).toBe("ready");
  });

  it("returns to waiting for a retry when the takeover never happens", () => {
    const s = setup();
    downloaded(s);
    s.clock.advance(SETTLE);
    expect(s.flow.phase()).toBe("applying");
    s.clock.advance(UPDATE_TAKEOVER_TIMEOUT_MS + 10);
    expect(s.flow.phase()).toBe("ready");
    expect(s.log.reloads).toBe(0);
  });

  it("ignores a worker that failed to install", () => {
    const s = setup();
    const worker = new FakeWorker();
    s.registration.found(worker);
    worker.become("redundant");
    expect(s.flow.phase()).toBe("idle");
    s.clock.advance(10_000);
    expect(s.log.notices).toEqual([]);
  });

  it("does not reload twice in a row", () => {
    const s = setup();
    s.state.recent = true;
    const worker = downloaded(s);
    s.clock.advance(60_000);
    expect(worker.sent).toEqual([]);
    s.state.recent = false;
    s.clock.advance(SETTLE);
    expect(worker.sent).toEqual([SKIP_WAITING_MESSAGE]);
  });
});

describe("update flow: the first worker and other tabs", () => {
  it("does not treat the first worker's installation as an update", () => {
    const s = setup({ controlled: false });
    const worker = new FakeWorker();
    s.registration.found(worker);
    worker.become("installed");
    expect(s.flow.phase()).toBe("idle");
    s.container.controller = {};
    s.container.takeOver();
    s.clock.advance(60_000);
    expect(s.log.reloads).toBe(0);
    expect(s.log.notices).toEqual([]);
  });

  it("still applies an update later in a session that began without a worker", () => {
    const s = setup({ controlled: false });
    const first = new FakeWorker();
    s.registration.found(first);
    first.become("installed");
    s.container.controller = {};
    s.container.takeOver();
    expect(s.log.reloads).toBe(0);
    const worker = downloaded(s);
    s.clock.advance(SETTLE);
    expect(worker.sent).toEqual([SKIP_WAITING_MESSAGE]);
    s.container.takeOver();
    expect(s.log.reloads).toBe(1);
  });

  it("reloads at a calm moment when another tab applied the update", () => {
    const s = setup({ calm: false });
    s.container.takeOver();
    s.clock.advance(60_000);
    expect(s.log.reloads).toBe(0);
    s.state.calm = true;
    s.clock.advance(UPDATE_POLL_MS * UPDATE_CALM_POLLS + 10);
    expect(s.log.reloads).toBe(1);
    expect(s.log.notices).toEqual([]);
  });
});

describe("update flow: checking", () => {
  it("asks the browser on launch every time", async () => {
    const s = setup();
    await s.flow.check("launch");
    await s.flow.check("launch");
    expect(s.log.updates).toBe(2);
  });

  it("limits automatic checks to one per minute", async () => {
    const s = setup();
    await s.flow.check("foreground");
    await s.flow.check("foreground");
    await s.flow.check("online");
    expect(s.log.updates).toBe(1);
    s.clock.advance(UPDATE_CHECK_GAP_MS + 1);
    await s.flow.check("foreground");
    expect(s.log.updates).toBe(2);
  });

  it("checks at once when a server refused this version", async () => {
    const s = setup();
    await s.flow.check("foreground");
    await s.flow.check("refused");
    expect(s.log.updates).toBe(2);
  });

  it("survives an update check that fails (offline)", async () => {
    const s = setup();
    s.registration.updateError = new Error("offline");
    await s.flow.check("launch");
    expect(s.log.errors).toEqual(["update-check.launch"]);
    expect(s.flow.phase()).toBe("idle");
    s.registration.updateError = null;
    await s.flow.check("launch");
    expect(s.log.updates).toBe(2);
  });

  it("does not ask again while an update is downloading or waiting", async () => {
    const s = setup({ calm: false });
    downloaded(s);
    await s.flow.check("launch");
    expect(s.log.updates).toBe(0);
  });

  it("notices a finished download when the check itself returns it", async () => {
    const s = setup({ calm: false });
    s.registration.update = async () => {
      s.registration.waiting = new FakeWorker("installed");
    };
    await s.flow.check("launch");
    expect(s.flow.phase()).toBe("ready");
  });
});
