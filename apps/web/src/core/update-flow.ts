/**
 * Moves the page to a newly deployed version without ever interrupting the player.
 *
 * The service worker downloads a new version in the background and then waits. This module notices
 * that the download finished, waits until the page is in a calm state (see `UpdateDeps.isSafe`),
 * tells the waiting worker to take over, and reloads the page once it has. Nothing here touches
 * the browser directly: the registration, the container and the page's own state come in through
 * `UpdateDeps`, so every rule below is covered by unit tests.
 */

/** The parts of a service worker this module uses. */
export interface UpdateWorker {
  readonly state: string;
  postMessage(message: unknown): void;
  addEventListener(type: "statechange", listener: () => void): void;
}

/** The parts of a `ServiceWorkerRegistration` this module uses. */
export interface UpdateRegistration {
  readonly waiting: UpdateWorker | null;
  readonly installing: UpdateWorker | null;
  update(): Promise<unknown>;
  addEventListener(type: "updatefound", listener: () => void): void;
}

/** The parts of `navigator.serviceWorker` this module uses. */
export interface UpdateContainer {
  readonly controller: unknown;
  addEventListener(type: "controllerchange", listener: () => void): void;
}

/** What the update flow needs from the page and the browser. */
export interface UpdateDeps {
  registration: UpdateRegistration;
  container: UpdateContainer;
  /**
   * True while a reload would lose nothing: the menu is showing, no match, editor, replay or online
   * room is open, and the player is not typing.
   */
  isSafe(): boolean;
  /** True when this tab already reloaded for an update a moment ago (stops a reload loop). */
  reloadedRecently(): boolean;
  /** Reloads the page; the implementation also records the moment for `reloadedRecently`. */
  reload(): void;
  /** Shows the one-line notice that the update is being applied. */
  notify(message: string): void;
  now(): number;
  setTimer(callback: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
  /** Receives failures that are expected to happen (offline update checks, for example). */
  onError(scope: string, error: unknown): void;
}

/** Why a check for a new version was asked for. */
export type UpdateCheckReason = "launch" | "foreground" | "online" | "refused";

/** Where an update currently stands. */
export type UpdatePhase = "idle" | "checking" | "downloading" | "ready" | "applying";

/** Controls of the update flow. */
export interface UpdateFlow {
  /** Starts watching the registration. Call once, as soon as the registration exists. */
  start(): void;
  /** Asks the browser whether a newer version exists. Cheap; safe to call often. */
  check(reason: UpdateCheckReason): Promise<void>;
  phase(): UpdatePhase;
}

/** How often a waiting update looks for a calm moment. */
export const UPDATE_POLL_MS = 1000;
/** Consecutive calm polls required before the switch starts, so a button just pressed wins. */
export const UPDATE_CALM_POLLS = 2;
/** How long the notice is shown before the switch. */
export const UPDATE_NOTICE_MS = 900;
/** How long to wait for the new worker to take control before looking for a calm moment again. */
export const UPDATE_TAKEOVER_TIMEOUT_MS = 5000;
/** Automatic checks (foreground, online) are skipped when the last one was more recent than this. */
export const UPDATE_CHECK_GAP_MS = 60_000;
/** The page text of the notice. */
export const UPDATE_NOTICE_TEXT = "Updating TetriZZ…";

/** The message the service worker listens for. */
export const SKIP_WAITING_MESSAGE = { type: "SKIP_WAITING" } as const;

/** Looks for a newer version and switches to it when a reload would lose nothing. */
export function createUpdateFlow(deps: UpdateDeps): UpdateFlow {
  // A page that had no worker in control (the very first visit) is not running old code when the
  // first worker takes over, so that change of control is not an update. Every later change is.
  let controlled = Boolean(deps.container.controller);

  let phase: UpdatePhase = "idle";
  let lastCheckAt = Number.NEGATIVE_INFINITY;
  let pollTimer: unknown = null;
  let timeoutTimer: unknown = null;
  let calmPolls = 0;
  // Another tab applied the update: this page still runs the old code under the new worker.
  let replaced = false;

  function stopPolling(): void {
    if (pollTimer !== null) deps.clearTimer(pollTimer);
    pollTimer = null;
    calmPolls = 0;
  }

  function startPolling(): void {
    if (pollTimer !== null) return;
    calmPolls = 0;
    const tick = (): void => {
      pollTimer = deps.setTimer(tick, UPDATE_POLL_MS);
      poll();
    };
    pollTimer = deps.setTimer(tick, UPDATE_POLL_MS);
  }

  function ready(): void {
    phase = "ready";
    startPolling();
  }

  function watch(worker: UpdateWorker): void {
    if (phase === "idle" || phase === "checking") phase = "downloading";
    const onChange = (): void => {
      if (worker.state === "installed") {
        if (deps.container.controller) ready();
        else if (phase === "downloading") phase = "idle";
      } else if (worker.state === "redundant" && phase === "downloading") {
        phase = deps.registration.waiting && deps.container.controller ? "ready" : "idle";
        if (phase === "ready") startPolling();
      }
    };
    worker.addEventListener("statechange", onChange);
    onChange();
  }

  function poll(): void {
    if (phase === "applying") return;
    if (phase !== "ready" && !replaced) {
      stopPolling();
      return;
    }
    if (!deps.isSafe()) {
      calmPolls = 0;
      return;
    }
    calmPolls += 1;
    if (calmPolls < UPDATE_CALM_POLLS) return;
    if (deps.reloadedRecently()) return;
    stopPolling();
    if (replaced) deps.reload();
    else apply();
  }

  function apply(): void {
    phase = "applying";
    deps.notify(UPDATE_NOTICE_TEXT);
    deps.setTimer(() => {
      const worker = deps.registration.waiting;
      if (!worker) {
        phase = "idle";
        return;
      }
      // The player may have started something while the notice was showing.
      if (!deps.isSafe()) {
        ready();
        return;
      }
      worker.postMessage(SKIP_WAITING_MESSAGE);
      timeoutTimer = deps.setTimer(() => {
        timeoutTimer = null;
        if (phase === "applying") ready();
      }, UPDATE_TAKEOVER_TIMEOUT_MS);
    }, UPDATE_NOTICE_MS);
  }

  function onControllerChange(): void {
    if (!controlled) {
      controlled = Boolean(deps.container.controller);
      return;
    }
    if (timeoutTimer !== null) deps.clearTimer(timeoutTimer);
    timeoutTimer = null;
    if (phase === "applying") {
      deps.reload();
      return;
    }
    replaced = true;
    startPolling();
  }

  return {
    start(): void {
      deps.registration.addEventListener("updatefound", () => {
        const worker = deps.registration.installing;
        if (worker) watch(worker);
      });
      deps.container.addEventListener("controllerchange", onControllerChange);
      if (deps.registration.waiting && deps.container.controller) ready();
      else if (deps.registration.installing) watch(deps.registration.installing);
    },

    async check(reason: UpdateCheckReason): Promise<void> {
      if (phase !== "idle") return;
      const at = deps.now();
      const forced = reason === "launch" || reason === "refused";
      if (!forced && at - lastCheckAt < UPDATE_CHECK_GAP_MS) return;
      lastCheckAt = at;
      phase = "checking";
      try {
        await deps.registration.update();
      } catch (error) {
        deps.onError(`update-check.${reason}`, error);
      }
      if (phase !== "checking") return;
      phase = "idle";
      if (deps.registration.waiting && deps.container.controller) ready();
    },

    phase: () => phase,
  };
}
