// @ts-nocheck
import { clock } from "../core/clock";
import { log } from "../core/logger";
import { requestPersistentStorage } from "../core/persistent-storage";
import { storage } from "../core/storage";

/** Startup: asks the browser to keep the saved data, unless the page was opened from a file. */

const KEY = "tetris_persist_try";
/** Long enough for the player to have started playing before a browser may show its own prompt. */
const ASK_AFTER_MS = 10_000;

if (location.protocol !== "file:") {
  setTimeout(() => {
    void requestPersistentStorage({
      storage: navigator.storage,
      lastAttempt: () => {
        try {
          return parseInt(storage.get(KEY), 10) || 0;
        } catch {
          return 0;
        }
      },
      recordAttempt: (at) => {
        try {
          storage.set(KEY, String(at));
        } catch (_) {
          log.debug("boot/39-persistent-storage.record", _);
        }
      },
      now: () => clock.wall(),
    });
  }, ASK_AFTER_MS);
}
