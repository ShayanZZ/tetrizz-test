import { describe, expect, it } from "vitest";
import {
  DISMISS_ACKNOWLEDGED_DAYS,
  DISMISS_CLOSED_DAYS,
  DISMISS_INSTALLED_DAYS,
  dismissedUntilAfter,
  parseDismissedUntil,
  shouldOfferInstall,
  type InstallOfferContext,
} from "../../apps/web/src/core/install-prompt";

const NOW = 1_800_000_000_000;

function context(change: Partial<InstallOfferContext> = {}): InstallOfferContext {
  return {
    standalone: false,
    inRoom: false,
    dismissedUntil: 0,
    now: NOW,
    resultsShowing: true,
    ...change,
  };
}

describe("shouldOfferInstall", () => {
  it("offers after a finished game when nothing is saved", () => {
    expect(shouldOfferInstall(context())).toBe(true);
  });

  it("never offers over anything but a result screen", () => {
    expect(shouldOfferInstall(context({ resultsShowing: false }))).toBe(false);
  });

  it("never offers to an installed app", () => {
    expect(shouldOfferInstall(context({ standalone: true }))).toBe(false);
  });

  it("never offers while the player is in a room", () => {
    expect(shouldOfferInstall(context({ inRoom: true }))).toBe(false);
  });

  it("stays away until the saved time has passed", () => {
    expect(shouldOfferInstall(context({ dismissedUntil: NOW + 1 }))).toBe(false);
    expect(shouldOfferInstall(context({ dismissedUntil: NOW }))).toBe(true);
    expect(shouldOfferInstall(context({ dismissedUntil: NOW - 1 }))).toBe(true);
  });
});

describe("parseDismissedUntil", () => {
  it("reads a saved number", () => {
    expect(parseDismissedUntil("1800000000000")).toBe(1_800_000_000_000);
  });

  it("treats missing, empty, damaged and non-positive values as nothing saved", () => {
    for (const raw of [null, undefined, "", "abc", "NaN", "-5", "0"]) {
      expect(parseDismissedUntil(raw)).toBe(0);
    }
  });
});

describe("dismissedUntilAfter", () => {
  it("adds whole days", () => {
    expect(dismissedUntilAfter(NOW, 1)).toBe(NOW + 86_400_000);
    expect(dismissedUntilAfter(NOW, 30)).toBe(NOW + 30 * 86_400_000);
  });

  it("uses longer waits for stronger answers", () => {
    expect(DISMISS_CLOSED_DAYS).toBeLessThan(DISMISS_ACKNOWLEDGED_DAYS);
    expect(DISMISS_ACKNOWLEDGED_DAYS).toBeLessThan(DISMISS_INSTALLED_DAYS);
  });
});
