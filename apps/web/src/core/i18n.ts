/**
 * The pure rules behind the page's string table. Nothing here touches the DOM, storage or the
 * network, so each rule is unit-tested; `i18n/index.ts` connects them to the page.
 *
 * A message is a string with three kinds of marks:
 *
 * - `{name}`      a value, HTML-escaped when inserted (a player's name can never add markup);
 * - `{!name}`     a value inserted as it is (the caller has already made it safe, for example a
 *                 number the page formatted);
 * - `{n, plural, one {# line} other {# lines}}`
 *                 a choice by the plural rule of the language; `#` stands for the number. The
 *                 categories are the ones `Intl.PluralRules` names (zero, one, two, few, many,
 *                 other); `other` is required.
 *
 * Inline markup is allowed only from {@link ALLOWED_TAGS}, so a language file can never carry a
 * script or a link.
 */

/** A table of messages: dotted key to message text. */
export type Messages = Readonly<Record<string, string>>;

/** Values a message can take. Numbers are formatted by the caller's number formatter. */
export type MessageParams = Readonly<Record<string, string | number>>;

/** What a language file says about itself. */
export interface LocaleMeta {
  /** BCP 47 tag, also the file name: `en`, `fa`, `pt-BR`. */
  readonly id: string;
  /** The language's own name, shown in the language list: `English`, `فارسی`. */
  readonly name: string;
  /** Writing direction. */
  readonly dir: "ltr" | "rtl";
  /** Numbering system for `Intl.NumberFormat`, when it is not the language's default. */
  readonly numberingSystem?: string;
  /** Calendar for dates (`gregory`, `persian`, ...), when it is not the language's default. */
  readonly calendar?: string;
}

/** The tags a message may contain, in the form `Intl`-free HTML text carries them. */
export const ALLOWED_TAGS: ReadonlySet<string> = new Set(["b", "i", "br", "span", "kbd"]);

const HTML_ESCAPES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Escapes text for use inside HTML. */
export function escapeText(value: string): string {
  return value.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c] ?? c);
}

/** Picks the plural category of `n` for `locale` (`one`, `other`, ...). */
export type PluralCategory = (n: number) => string;

/** Builds a {@link PluralCategory} from the browser's `Intl.PluralRules`. */
export function pluralRuleFor(locale: string): PluralCategory {
  let rules: Intl.PluralRules;
  try {
    rules = new Intl.PluralRules(locale);
  } catch {
    rules = new Intl.PluralRules("en");
  }
  return (n) => rules.select(n);
}

/** How {@link formatMessage} turns a number into text. */
export type NumberText = (n: number) => string;

/** What {@link formatMessage} needs from the page's current language. */
export interface FormatContext {
  readonly plural: PluralCategory;
  readonly number: NumberText;
  /** How a `{name}` value is made safe for the place the text goes; HTML escaping when left out. */
  readonly escape?: (text: string) => string;
}

/** The context English uses; also what unit tests run with. */
export const ENGLISH_CONTEXT: FormatContext = {
  plural: pluralRuleFor("en"),
  number: (n) => String(n),
};

/**
 * Finds the index of the `}` that closes the `{` at `open`, or -1. Braces inside a plural's
 * branches nest, so the count is kept.
 */
function closingBrace(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    const c = text[i];
    if (c === "{") depth += 1;
    else if (c === "}") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** Splits `one {# line} other {# lines}` into `{ one: "# line", other: "# lines" }`. */
function parseBranches(text: string): Record<string, string> {
  const branches: Record<string, string> = {};
  let i = 0;
  while (i < text.length) {
    while (i < text.length && /\s/.test(text[i] ?? "")) i += 1;
    if (i >= text.length) break;
    const start = i;
    while (i < text.length && !/[\s{]/.test(text[i] ?? "")) i += 1;
    const category = text.slice(start, i);
    while (i < text.length && /\s/.test(text[i] ?? "")) i += 1;
    if (text[i] !== "{") break;
    const end = closingBrace(text, i);
    if (end < 0) break;
    branches[category] = text.slice(i + 1, end);
    i = end + 1;
  }
  return branches;
}

/**
 * Fills a message in. A mark whose value is missing is left as it was written, so a forgotten
 * parameter shows up on screen instead of silently vanishing.
 */
export function formatMessage(
  template: string,
  params: MessageParams | undefined,
  context: FormatContext = ENGLISH_CONTEXT,
): string {
  let out = "";
  let i = 0;
  while (i < template.length) {
    const open = template.indexOf("{", i);
    if (open < 0) {
      out += template.slice(i);
      break;
    }
    out += template.slice(i, open);
    const close = closingBrace(template, open);
    if (close < 0) {
      out += template.slice(open);
      break;
    }
    out += resolveMark(
      template.slice(open + 1, close),
      template.slice(open, close + 1),
      params,
      context,
    );
    i = close + 1;
  }
  return out;
}

/** The text one `{...}` mark stands for; `literal` is the mark as written, braces included. */
function resolveMark(
  body: string,
  literal: string,
  params: MessageParams | undefined,
  context: FormatContext,
): string {
  const plural = /^\s*([A-Za-z_][\w]*)\s*,\s*plural\s*,([\s\S]*)$/.exec(body);
  if (plural) {
    const name = plural[1] ?? "";
    const value = params?.[name];
    if (typeof value !== "number") return literal;
    const branches = parseBranches(plural[2] ?? "");
    const chosen = branches[`=${value}`] ?? branches[context.plural(value)] ?? branches["other"];
    if (chosen === undefined) return literal;
    return formatMessage(chosen.replace(/#/g, context.number(value)), params, context);
  }
  const raw = body.startsWith("!");
  const name = (raw ? body.slice(1) : body).trim();
  if (!/^[A-Za-z_][\w]*$/.test(name)) return literal;
  const value = params?.[name];
  if (value === undefined) return literal;
  const text = typeof value === "number" ? context.number(value) : value;
  return raw ? text : (context.escape ?? escapeText)(text);
}

/** The names a message takes (`{n}`, `{!html}`, and the `n` of a plural), in first-seen order. */
export function placeholderNames(template: string): string[] {
  const found: string[] = [];
  const add = (name: string) => {
    if (!found.includes(name)) found.push(name);
  };
  const scan = (text: string) => {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf("{", i);
      if (open < 0) return;
      const close = closingBrace(text, open);
      if (close < 0) return;
      const body = text.slice(open + 1, close);
      const plural = /^\s*([A-Za-z_][\w]*)\s*,\s*plural\s*,([\s\S]*)$/.exec(body);
      if (plural) {
        add(plural[1] ?? "");
        for (const branch of Object.values(parseBranches(plural[2] ?? ""))) scan(branch);
      } else {
        const name = (body.startsWith("!") ? body.slice(1) : body).trim();
        if (/^[A-Za-z_][\w]*$/.test(name)) add(name);
      }
      i = close + 1;
    }
  };
  scan(template);
  return found;
}

/** Turns the HTML text of a message into plain text: tags dropped (a `<br>` is a space), entities decoded. */
export function plainTemplate(template: string): string {
  return template
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&(amp|lt|gt|quot|#39);/g, (_, name: string) => {
      const table: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" };
      return table[name] ?? "";
    })
    .replace(/\s+/g, " ")
    .trim();
}

/** The inline tags a message uses, as a sorted list with repeats (`["b", "b", "br"]`). */
export function tagsOf(template: string): string[] {
  const tags: string[] = [];
  for (const match of template.matchAll(/<([A-Za-z][A-Za-z0-9-]*)/g)) {
    tags.push((match[1] ?? "").toLowerCase());
  }
  return tags.sort();
}

/** The reasons a message is not acceptable in a language file; empty means fine. */
export function messageProblems(
  key: string,
  message: string,
  source: string | undefined,
): string[] {
  const problems: string[] = [];
  if (typeof message !== "string") return [`${key}: not text`];
  for (const tag of new Set(tagsOf(message))) {
    if (!ALLOWED_TAGS.has(tag)) problems.push(`${key}: tag <${tag}> is not allowed`);
  }
  if (/\son[a-z]+\s*=|javascript:/i.test(message))
    problems.push(`${key}: scripting is not allowed`);
  if (source !== undefined) {
    const want = placeholderNames(source).sort().join(",");
    const have = placeholderNames(message).sort().join(",");
    if (want !== have)
      problems.push(`${key}: placeholders {${have}} differ from the source {${want}}`);
    if (tagsOf(source).join(",") !== tagsOf(message).join(",")) {
      problems.push(`${key}: inline tags differ from the source`);
    }
  }
  return problems;
}

/**
 * Chooses the language to start in: the first of `requested` (the saved choice, then the
 * browser's list) that `available` has, matching `pt-BR` to `pt-BR` first and then to `pt`.
 * Falls back to `fallback`.
 */
export function chooseLocale(
  requested: readonly (string | null | undefined)[],
  available: readonly string[],
  fallback = "en",
): string {
  const lower = new Map(available.map((id) => [id.toLowerCase(), id]));
  for (const wish of requested) {
    if (!wish) continue;
    const tag = wish.trim().toLowerCase().replace(/_/g, "-");
    const exact = lower.get(tag);
    if (exact) return exact;
    const base = tag.split("-")[0] ?? "";
    const byBase = lower.get(base);
    if (byBase) return byBase;
  }
  return fallback;
}

/** One entry of the language list in Options. */
export interface LanguageChoice {
  readonly id: string;
  /** The language's own name, as its file wrote it. */
  readonly name: string;
  readonly dir: "ltr" | "rtl";
}

/**
 * The entries of the language list in Options, in the order given (English first). A list of
 * fewer than two languages gives nothing: with only English there is no choice to offer, so the
 * page shows no language row at all. A tag that appears twice is listed once.
 */
export function languageChoices(locales: readonly LocaleMeta[]): LanguageChoice[] {
  const seen = new Set<string>();
  const choices: LanguageChoice[] = [];
  for (const meta of locales) {
    if (seen.has(meta.id)) continue;
    seen.add(meta.id);
    choices.push({ id: meta.id, name: meta.name, dir: meta.dir });
  }
  return choices.length > 1 ? choices : [];
}

/**
 * Turns every message of a table into a visibly changed copy, for tests: letters are replaced by
 * accented ones and the text is wrapped in `[` `]`, keeping placeholders, plural marks and tags
 * untouched. Text on screen that is not in this form was never put in the table.
 */
export function pseudoMessage(message: string): string {
  const swap: Readonly<Record<string, string>> = {
    a: "à",
    b: "ƀ",
    c: "ç",
    d: "ð",
    e: "é",
    f: "ƒ",
    g: "ĝ",
    h: "ĥ",
    i: "í",
    j: "ĵ",
    k: "ķ",
    l: "ļ",
    m: "ɱ",
    n: "ñ",
    o: "ö",
    p: "þ",
    q: "ƣ",
    r: "ŕ",
    s: "š",
    t: "ţ",
    u: "ü",
    v: "ṽ",
    w: "ŵ",
    x: "ẋ",
    y: "ý",
    z: "ž",
  };
  let out = "";
  let i = 0;
  while (i < message.length) {
    const c = message[i] ?? "";
    if (c === "{") {
      const close = closingBrace(message, i);
      if (close > 0) {
        const body = message.slice(i + 1, close);
        if (/^\s*[A-Za-z_]\w*\s*,\s*plural\s*,/.test(body)) {
          const head = /^(\s*[A-Za-z_]\w*\s*,\s*plural\s*,)([\s\S]*)$/.exec(body);
          const branches = parseBranches(head?.[2] ?? "");
          const rebuilt = Object.entries(branches)
            .map(([category, text]) => `${category} {${pseudoMessage(text)}}`)
            .join(" ");
          out += `{${head?.[1] ?? ""} ${rebuilt}}`;
        } else {
          out += message.slice(i, close + 1);
        }
        i = close + 1;
        continue;
      }
    }
    if (c === "<") {
      const end = message.indexOf(">", i);
      if (end > 0) {
        out += message.slice(i, end + 1);
        i = end + 1;
        continue;
      }
    }
    if (c === "&") {
      const end = message.indexOf(";", i);
      if (end > 0 && end - i <= 8) {
        out += message.slice(i, end + 1);
        i = end + 1;
        continue;
      }
    }
    const lowered = c.toLowerCase();
    const swapped = swap[lowered];
    out += swapped ? (c === lowered ? swapped : swapped.toUpperCase()) : c;
    i += 1;
  }
  return out.trim() === "" ? out : `[${out}]`;
}

/** The code point of the digit zero of each decimal digit script the page can write or read. */
const DIGIT_ZEROS: readonly number[] = [
  0x0660, 0x06f0, 0x07c0, 0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66,
  0x0e50, 0x0ed0, 0x0f20, 0x1040, 0x17e0, 0x1810, 0xff10,
];

/**
 * Turns what a player typed into a number's text that `parseFloat` and `parseInt` read: digits of
 * any script above become 0-9, the Arabic decimal mark (`٫`) and the language's own decimal mark
 * (`decimalMark`, for example a comma) become `.`, a minus sign becomes `-`, and grouping marks,
 * spaces and direction marks are dropped. Text that is not a number stays as wrong as it was, so
 * the caller's own check still refuses it. A comma is only a decimal mark where the language
 * says so: `1,500` typed in English is still read as `1`, as before.
 */
export function normalizeNumberText(text: string, decimalMark = "."): string {
  let out = "";
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (ch === decimalMark) {
      out += ".";
      continue;
    }
    if (cp < 0x80) {
      out += ch;
      continue;
    }
    const zero = DIGIT_ZEROS.find((z) => cp >= z && cp < z + 10);
    if (zero !== undefined) out += String(cp - zero);
    else if (cp === 0x066b) out += ".";
    else if (cp === 0x2212 || cp === 0x2013) out += "-";
    else if (/[\s\u066c\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/u.test(ch)) continue;
    else out += ch;
  }
  return out;
}

/**
 * The languages whose letters come from the Arabic-script font (`styles/31-arabic-script-font.css`).
 * `styles/33-arabic-word-spacing.css` names the same list in its `:lang()` selectors; a unit test
 * keeps the two equal.
 */
export const ARABIC_SCRIPT_LANGUAGES: readonly string[] = [
  "fa",
  "ar",
  "ur",
  "ps",
  "ckb",
  "ug",
  "sd",
];

/** True when `tag` (`fa`, `fa-IR`, ...) is one of the languages drawn with the Arabic-script font. */
export function usesArabicScript(tag: string): boolean {
  const primary = tag.toLowerCase().split("-")[0] ?? "";
  return ARABIC_SCRIPT_LANGUAGES.includes(primary);
}

/** The width of a space in the Arabic-script font (Vazirmatn), in em; read from the font file. */
export const ARABIC_SPACE_EM = 0.269;

/**
 * The `word-spacing` (in em, never above 0) that makes the space the page's text font draws
 * between two words of an Arabic-script language as wide as the Arabic-script font's own.
 * `pageSpaceEm` is the width of a space in that text font, measured in the page: 0.6 for IBM Plex
 * Mono, which gives -0.331. A font whose space is already as narrow, or narrower, gets 0, so the
 * words of a line never move closer than the font would put them; an unusable measure gets 0.
 */
export function arabicSpaceFix(pageSpaceEm: number): number {
  if (!Number.isFinite(pageSpaceEm) || pageSpaceEm <= 0) return 0;
  const fix = Math.round((ARABIC_SPACE_EM - pageSpaceEm) * 1000) / 1000;
  return fix < 0 ? fix : 0;
}
