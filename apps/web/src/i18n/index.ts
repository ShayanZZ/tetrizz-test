/**
 * The page's string table at run time: which language is showing, how a key becomes text, and how
 * the text already in the markup (`data-i18n` attributes) is filled in.
 *
 * Every piece of text the player reads comes from a message table in `./locales/`. English is
 * bundled with the page; every other language is a file in that folder that is found by name,
 * loaded when it is chosen, and falls back to English for any key it does not have. Adding a
 * language is adding one file (`docs/TRANSLATING.md`). The rules for messages (placeholders,
 * plurals, allowed markup) live in `core/i18n.ts`.
 *
 * Markup attributes:
 *
 * - `data-i18n="key"`            the element's content is the message (inline markup allowed);
 * - `data-i18n-words="key"`      the message split into words, each in `<span class="w">`, so a
 *                                button label wraps between words and never inside one;
 * - `data-i18n-attr="a:key;b:key"`  attributes set from messages, as plain text;
 * - `data-i18n-args='{"n":1}'`   values for the placeholders of the messages above.
 */
import {
  ENGLISH_CONTEXT,
  chooseLocale,
  formatMessage,
  normalizeNumberText,
  plainTemplate,
  pluralRuleFor,
  type FormatContext,
  type LocaleMeta,
  type MessageParams,
  type Messages,
} from "../core/i18n";
import { log } from "../core/logger";
import { storage } from "../core/storage";
import { messages as english, meta as englishMeta, type MessageKey } from "./locales/en";

export type { MessageKey };

type LocaleModule = { meta: LocaleMeta; messages: Messages };

const loaders = import.meta.glob<LocaleModule>("./locales/*.ts");
const allMeta = import.meta.glob<LocaleMeta>("./locales/*.ts", { import: "meta", eager: true });

/** The language showing now. */
export const i18nState: {
  meta: LocaleMeta;
  messages: Messages;
  context: FormatContext;
  numbers: Intl.NumberFormat;
} = {
  meta: englishMeta,
  messages: english,
  context: ENGLISH_CONTEXT,
  numbers: new Intl.NumberFormat("en"),
};

const listeners = new Set<() => void>();
const warned = new Set<string>();

function contextFor(meta: LocaleMeta, numbers: Intl.NumberFormat): FormatContext {
  return { plural: pluralRuleFor(meta.id), number: (n) => numbers.format(n) };
}

/** The language's tag with the numbering system and, for dates, the calendar it asks for. */
function localeTag(meta: LocaleMeta, withCalendar = false): string {
  const keys: string[] = [];
  if (withCalendar && meta.calendar) keys.push(`ca-${meta.calendar}`);
  if (meta.numberingSystem) keys.push(`nu-${meta.numberingSystem}`);
  return keys.length ? `${meta.id}-u-${keys.join("-")}` : meta.id;
}

function numberFormat(meta: LocaleMeta, options?: Intl.NumberFormatOptions): Intl.NumberFormat {
  const tag = localeTag(meta);
  try {
    return new Intl.NumberFormat(tag, options);
  } catch {
    return new Intl.NumberFormat("en", options);
  }
}

function templateFor(key: string): string {
  const own = i18nState.messages[key];
  if (own !== undefined) return own;
  const fallback = (english as Messages)[key];
  if (fallback !== undefined) return fallback;
  if (!warned.has(key)) {
    warned.add(key);
    log.warn("i18n/missing", key);
  }
  return key;
}

/**
 * The text for `key` as HTML: `{name}` values are escaped, inline markup of the message is kept.
 * Use it for text that goes into `innerHTML` or a template string.
 */
export function t(key: MessageKey, params?: MessageParams): string {
  return formatMessage(templateFor(key), params, i18nState.context);
}

/** The text for `key` as plain text (no markup, nothing escaped): for attributes and `textContent`. */
export function tPlain(key: MessageKey, params?: MessageParams): string {
  return formatMessage(plainTemplate(templateFor(key)), params, {
    ...i18nState.context,
    escape: (s) => s,
  });
}

/** A number written the way the current language writes numbers. */
export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return (options ? numberFormat(i18nState.meta, options) : i18nState.numbers).format(value);
}

let plainFormatsFor: LocaleMeta | null = null;
const plainFormats = new Map<number, Intl.NumberFormat>();

/**
 * A formatter that writes digits the way the language does but adds no grouping, so a number
 * that English writes as `1234`, `07` or `1.50` is still those digits (in the language's own
 * script and with its decimal mark). Kept for the language showing now and per size: building
 * one is slow, and the HUD asks for several on every frame.
 */
function plainFormat(
  minIntegerDigits: number,
  minFractionDigits: number,
  maxFractionDigits: number,
): Intl.NumberFormat {
  if (plainFormatsFor !== i18nState.meta) {
    plainFormats.clear();
    plainFormatsFor = i18nState.meta;
  }
  const key = (minIntegerDigits * 16 + minFractionDigits) * 16 + maxFractionDigits;
  let format = plainFormats.get(key);
  if (!format) {
    format = numberFormat(i18nState.meta, {
      useGrouping: false,
      minimumIntegerDigits: minIntegerDigits,
      minimumFractionDigits: minFractionDigits,
      maximumFractionDigits: maxFractionDigits,
    });
    plainFormats.set(key, format);
  }
  return format;
}

/** A whole number without grouping, padded with zeros to `minDigits` (`7` as `07` for 2). */
export function formatInt(value: number, minDigits = 1): string {
  return plainFormat(minDigits, 0, 0).format(value);
}

/**
 * A number with exactly `digits` decimals and no grouping (a pieces-per-second value, a time's
 * tenths). The rounding is `toFixed`'s, which looks at the exact value of the double (9.95 is
 * 9.9); `Intl` rounds the shortest text of it instead (9.95 is 10.0), and the English page must
 * keep the numbers it always showed. The rounded value then only needs its digits and mark.
 */
export function formatFixed(value: number, digits: number): string {
  return plainFormat(1, digits, digits).format(Number(value.toFixed(digits)));
}

/**
 * A number with at most `digits` decimals and no trailing zeros (`1.5`, `0.02`, `600`): the
 * value of a stepper. Rounds like {@link formatFixed}.
 */
export function formatTrimmed(value: number, digits: number): string {
  return plainFormat(1, 0, digits).format(Number(value.toFixed(digits)));
}

/** The decimal mark of the language showing (`.` in English, `٫` in Persian). */
export function decimalMark(): string {
  const part = plainFormat(1, 1, 1)
    .formatToParts(1.5)
    .find((p) => p.type === "decimal");
  return part ? part.value : ".";
}

/**
 * What a player typed in a number field, as text `parseFloat` and `parseInt` read: digits of any
 * script and the language's decimal mark are accepted next to 0-9 and `.`.
 */
export function readNumberText(text: string): string {
  return normalizeNumberText(text.trim(), decimalMark());
}

let dateFormatFor: LocaleMeta | null = null;
let dateFormat: Intl.DateTimeFormat | null = null;

/** The parts of a saved date, each written in the language's digits and calendar. */
export interface DateTexts {
  readonly year: string;
  readonly month: string;
  readonly day: string;
  readonly hour: string;
  readonly minute: string;
}

/**
 * The year, month, day, hour and minute of `date` in the local time zone, as the language
 * writes them: its digits, and its calendar (the language's own, unless its file names one;
 * Gregorian for English). Month, day, hour and minute have two digits. The caller decides the
 * order and the marks between them.
 */
export function dateTexts(date: Date): DateTexts {
  if (dateFormatFor !== i18nState.meta || !dateFormat) {
    dateFormatFor = i18nState.meta;
    const options: Intl.DateTimeFormatOptions = {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    };
    try {
      dateFormat = new Intl.DateTimeFormat(localeTag(i18nState.meta, true), options);
    } catch {
      dateFormat = new Intl.DateTimeFormat("en", options);
    }
  }
  const found: Record<string, string> = {};
  for (const part of dateFormat.formatToParts(date)) found[part.type] = part.value;
  return {
    year: found.year ?? "",
    month: found.month ?? "",
    day: found.day ?? "",
    hour: found.hour ?? "",
    minute: found.minute ?? "",
  };
}

/** The languages the page has, English first, each as its own file declared them. */
export function availableLocales(): LocaleMeta[] {
  const list = Object.values(allMeta);
  return list.sort((a, b) =>
    a.id === "en" ? -1 : b.id === "en" ? 1 : a.name.localeCompare(b.name),
  );
}

/** The tag of the language showing now. */
export function currentLocale(): string {
  return i18nState.meta.id;
}

/** Runs `listener` after every language change; returns the function that stops it. */
export function onLocaleChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function parseArgs(raw: string | null): MessageParams | undefined {
  if (!raw) return undefined;
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === "object" ? (value as MessageParams) : undefined;
  } catch {
    return undefined;
  }
}

/** Fills in every marked element at or under `root` from the current language. */
export function applyStatic(root: ParentNode = document): void {
  for (const element of root.querySelectorAll<HTMLElement>("[data-i18n]")) {
    element.innerHTML = t(
      element.dataset["i18n"] as MessageKey,
      parseArgs(element.getAttribute("data-i18n-args")),
    );
  }
  for (const element of root.querySelectorAll<HTMLElement>("[data-i18n-words]")) {
    const words = t(element.dataset["i18nWords"] as MessageKey).split(/\s+/);
    element.innerHTML = words.map((word) => `<span class="w">${word}</span>`).join(" ");
  }
  for (const element of root.querySelectorAll<HTMLElement>("[data-i18n-attr]")) {
    const params = parseArgs(element.getAttribute("data-i18n-args"));
    for (const pair of (element.dataset["i18nAttr"] ?? "").split(";")) {
      const [attribute, key] = pair.split(":");
      if (attribute && key) element.setAttribute(attribute, tPlain(key as MessageKey, params));
    }
  }
}

function setDocumentLanguage(meta: LocaleMeta): void {
  document.documentElement.lang = meta.id;
  document.documentElement.dir = meta.dir;
}

/**
 * Switches the page to language `id`: loads its file (English needs none), refills the marked
 * text, sets `lang` and `dir` on the document and tells the listeners. `remember` stores the
 * choice for the next visit. Returns false, and changes nothing, for a language the page does not
 * have or a file that fails to load.
 */
export async function setLocale(id: string, remember = true): Promise<boolean> {
  let module: LocaleModule;
  if (id === englishMeta.id) {
    module = { meta: englishMeta, messages: english };
  } else {
    const load = loaders[`./locales/${id}.ts`];
    if (!load) return false;
    try {
      module = await load();
    } catch (error) {
      log.warn("i18n/load", id, error);
      return false;
    }
  }
  i18nState.meta = module.meta;
  i18nState.messages = module.messages;
  i18nState.numbers = numberFormat(module.meta);
  i18nState.context = contextFor(module.meta, i18nState.numbers);
  setDocumentLanguage(module.meta);
  applyStatic();
  if (remember) {
    try {
      storage.set("tetris_lang", id);
    } catch (error) {
      log.warn("i18n/store", error);
    }
  }
  for (const listener of listeners) listener();
  return true;
}

/**
 * Chooses the starting language (the saved choice, then the browser's list, then English) and
 * applies it. English is applied at once; another language arrives when its file has loaded.
 */
export async function initLocale(): Promise<void> {
  let saved: string | null = null;
  try {
    saved = storage.get("tetris_lang");
  } catch {
    /* storage may be blocked; the browser's list is used */
  }
  const wanted = chooseLocale(
    [saved, ...(navigator.languages ?? [navigator.language])],
    availableLocales().map((m) => m.id),
  );
  if (wanted === englishMeta.id) {
    setDocumentLanguage(englishMeta);
    applyStatic();
    return;
  }
  if (!(await setLocale(wanted, false))) applyStatic();
}

/**
 * For tests: shows `table` as the language (keys it lacks fall back to English), without
 * storing anything. Passing `null` returns to English.
 */
export function useMessagesForTest(table: Messages | null, meta?: Partial<LocaleMeta>): void {
  const merged: LocaleMeta = { ...englishMeta, ...meta };
  i18nState.meta = table ? merged : englishMeta;
  i18nState.messages = table ?? english;
  i18nState.numbers = numberFormat(i18nState.meta);
  i18nState.context = contextFor(i18nState.meta, i18nState.numbers);
  setDocumentLanguage(i18nState.meta);
  applyStatic();
  for (const listener of listeners) listener();
}
