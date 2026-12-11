/**
 * When to offer the "install the app" dialog.
 *
 * The offer comes after the player has finished a game (they have seen what the game is and have
 * a reason to keep it), never over the main menu on first load. Once answered, it stays away for a
 * number of days that depends on the answer. This module holds only the rules; the page reads its
 * own state and the browser storage and passes them in.
 */

/** Days the dialog stays away after the player closes it without choosing. */
export const DISMISS_CLOSED_DAYS = 1;

/** Days it stays away after the player says they know how to install ("GOT IT"). */
export const DISMISS_ACKNOWLEDGED_DAYS = 7;

/** Days it stays away after the browser's own install prompt was shown. */
export const DISMISS_INSTALLED_DAYS = 30;

const DAY_MS = 864e5;

/** What the page knows at the moment it considers showing the dialog. */
export interface InstallOfferContext {
  /** The page already runs as an installed app. */
  standalone: boolean;
  /** The player is in an online room or joined one from a link; a dialog would interrupt others. */
  inRoom: boolean;
  /** The saved "do not offer before this time" (epoch milliseconds), 0 when nothing is saved. */
  dismissedUntil: number;
  /** The current wall-clock time in epoch milliseconds. */
  now: number;
  /** A finished game's result screen is showing and nothing else (no dialog, no new game). */
  resultsShowing: boolean;
}

/** Reads the saved "do not offer before" value; anything that is not a positive number is 0. */
export function parseDismissedUntil(raw: string | null | undefined): number {
  const value = parseInt(raw ?? "", 10);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** The time before which the dialog is not offered again after an answer given at `now`. */
export function dismissedUntilAfter(now: number, days: number): number {
  return now + days * DAY_MS;
}

/** True when the install dialog should open now. */
export function shouldOfferInstall(context: InstallOfferContext): boolean {
  if (context.standalone || context.inRoom || !context.resultsShowing) return false;
  return context.now >= context.dismissedUntil;
}
