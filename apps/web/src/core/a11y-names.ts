/**
 * The pure rules behind the page's accessible names and focus return. Nothing here touches the
 * DOM, so each rule is unit-tested; `ui/a11y.ts` reads the page and applies them.
 */

/** What a stepper's small buttons do, for their spoken names. */
export type StepperAction = "decrease" | "increase" | "reset";

/** Longest label kept, so a long hint text never becomes a spoken name. */
const MAX_LABEL = 60;

/**
 * Turns the text of a row label into a spoken name: runs of whitespace (including line breaks
 * from the markup) become one space, a trailing colon is dropped, and the result is cut at
 * {@link MAX_LABEL} characters on a word boundary. Returns "" for nothing usable.
 */
export function cleanLabel(raw: string | null | undefined): string {
  if (!raw) return "";
  let text = raw.replace(/\s+/g, " ").trim().replace(/:$/, "").trim();
  if (text.length > MAX_LABEL) {
    const cut = text.slice(0, MAX_LABEL);
    const space = cut.lastIndexOf(" ");
    text = (space > 20 ? cut.slice(0, space) : cut).trim();
  }
  return text;
}

/** The spoken name of a stepper's minus, plus or reset button: "Decrease DAS". */
export function stepperName(label: string, action: StepperAction): string {
  const verb = action === "decrease" ? "Decrease" : action === "increase" ? "Increase" : "Reset";
  return label ? `${verb} ${label}` : verb;
}

/**
 * The spoken name of a button that cycles through values (it shows the current one as its text):
 * "LABEL: VALUE". With no label the value alone is the name, with no value the label is.
 */
export function cycleName(label: string, value: string | null | undefined): string {
  const shown = cleanLabel(value);
  if (!label) return shown;
  return shown ? `${label}: ${shown}` : label;
}

/** The spoken name of a group's reset button: "Reset Handling". */
export function groupResetName(groupTitle: string): string {
  return groupTitle ? `Reset ${groupTitle}` : "Reset";
}

/** What is known when a window closes, to decide whether the focus goes back to its opener. */
export interface FocusReturnFacts {
  /** The control that had the focus when the window opened was remembered. */
  hadOpener: boolean;
  /** That control is still in the page. */
  openerConnected: boolean;
  /** That control can be seen and reached now (not hidden, not inert, not in a closed overlay). */
  openerReachable: boolean;
  /** The control sits inside a menu or window, not on the game's own controls. */
  openerInMenu: boolean;
  /** The focus is nowhere useful: on the page body, or still inside the window that closed. */
  focusLost: boolean;
}

/**
 * True when closing a window should put the focus back where it came from. All five facts must
 * hold. The menu condition matters: after a pause or a game, focus on a button would let the next
 * Space or Enter press that button instead of playing, so the game's own controls never get it.
 */
export function shouldReturnFocus(facts: FocusReturnFacts): boolean {
  return (
    facts.hadOpener &&
    facts.openerConnected &&
    facts.openerReachable &&
    facts.openerInMenu &&
    facts.focusLost
  );
}

/** One piece of the result screen, as the page shows it. */
export interface ResultPart {
  /** Heading of the piece, for example "SCORE"; may be empty. */
  label: string;
  /** Its text, for example "12,400"; empty pieces are skipped. */
  value: string;
}

/**
 * The line read aloud when the result screen opens: the title, then each filled piece as
 * "LABEL VALUE", separated by full stops. At most `limit` pieces are read so the line stays short.
 */
export function resultAnnouncement(title: string, parts: ResultPart[], limit = 4): string {
  const pieces: string[] = [];
  const head = cleanLabel(title);
  if (head) pieces.push(head);
  let used = 0;
  for (const part of parts) {
    if (used >= limit) break;
    const value = part.value.replace(/\s+/g, " ").trim();
    if (!value) continue;
    const label = cleanLabel(part.label);
    pieces.push(label ? `${label} ${value}` : value);
    used++;
  }
  return pieces.join(". ");
}
