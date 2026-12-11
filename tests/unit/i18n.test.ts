import { describe, expect, it } from "vitest";
import {
  ENGLISH_CONTEXT,
  chooseLocale,
  escapeText,
  formatMessage,
  languageChoices,
  messageProblems,
  placeholderNames,
  plainTemplate,
  pluralRuleFor,
  pseudoMessage,
  tagsOf,
  type FormatContext,
  type LocaleMeta,
  type Messages,
} from "../../apps/web/src/core/i18n";

const arabicLike: FormatContext = { plural: pluralRuleFor("ar"), number: (n) => String(n) };

describe("formatMessage", () => {
  it("leaves a message without marks as it is", () => {
    expect(formatMessage("SAVE BOARD", undefined)).toBe("SAVE BOARD");
  });

  it("fills {name} with escaped text and {!name} as it is", () => {
    expect(formatMessage("Hello {name}", { name: "<b>Zed</b> & co" })).toBe(
      "Hello &lt;b&gt;Zed&lt;/b&gt; &amp; co",
    );
    expect(formatMessage("Rank {!rank}", { rank: "<b>1</b>" })).toBe("Rank <b>1</b>");
  });

  it("formats numbers with the context's number formatter", () => {
    const grouped: FormatContext = { ...ENGLISH_CONTEXT, number: (n) => n.toLocaleString("en-US") };
    expect(formatMessage("{n} points", { n: 1234567 }, grouped)).toBe("1,234,567 points");
  });

  it("leaves a mark whose value is missing as written", () => {
    expect(formatMessage("Round {n}", {})).toBe("Round {n}");
    expect(formatMessage("Round {n}", undefined)).toBe("Round {n}");
  });

  it("keeps an unclosed brace as text", () => {
    expect(formatMessage("a { b", {})).toBe("a { b");
  });

  it("chooses a plural branch by the language's rule", () => {
    const m = "{n, plural, one {# line} other {# lines}}";
    expect(formatMessage(m, { n: 1 })).toBe("1 line");
    expect(formatMessage(m, { n: 0 })).toBe("0 lines");
    expect(formatMessage(m, { n: 4 })).toBe("4 lines");
  });

  it("supports exact matches and languages with more categories", () => {
    const m =
      "{n, plural, =0 {none} zero {zero} one {one} two {two} few {few} many {many} other {other}}";
    expect(formatMessage(m, { n: 0 }, arabicLike)).toBe("none");
    expect(formatMessage(m, { n: 2 }, arabicLike)).toBe("two");
    expect(formatMessage(m, { n: 5 }, arabicLike)).toBe("few");
    expect(formatMessage(m, { n: 11 }, arabicLike)).toBe("many");
  });

  it("fills marks inside a plural branch and around it", () => {
    const m = "{name} cleared {n, plural, one {# line} other {# lines}} in {!time}";
    expect(formatMessage(m, { name: "A&B", n: 2, time: "1:05" })).toBe(
      "A&amp;B cleared 2 lines in 1:05",
    );
  });

  it("falls back to `other`, and to the written mark when there is nothing to use", () => {
    expect(formatMessage("{n, plural, other {many}}", { n: 1 })).toBe("many");
    expect(formatMessage("{n, plural, one {x}}", { n: 5 })).toBe("{n, plural, one {x}}");
    expect(formatMessage("{n, plural, other {x}}", { n: "5" })).toBe("{n, plural, other {x}}");
  });
});

describe("escapeText and plainTemplate", () => {
  it("escapes the five HTML characters", () => {
    expect(escapeText(`<a href="x">'&'</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;",
    );
  });

  it("turns a message into plain text", () => {
    expect(plainTemplate('SINGLE <br class="mm-br">PLAYER')).toBe("SINGLE PLAYER");
    expect(plainTemplate("QUEUE &amp; HOLD <b>now</b>")).toBe("QUEUE & HOLD now");
  });
});

describe("placeholderNames and tagsOf", () => {
  it("lists every name once, including the plural's own", () => {
    expect(placeholderNames("{a} {!b} {a} {n, plural, one {{c} #} other {# {d}}}")).toEqual([
      "a",
      "b",
      "n",
      "c",
      "d",
    ]);
  });

  it("lists opening tags only, sorted", () => {
    expect(tagsOf('<b>x</b> <br class="a"> <span class="zz">y</span>')).toEqual([
      "b",
      "br",
      "span",
    ]);
  });
});

describe("messageProblems", () => {
  it("accepts a translation with the same marks and tags", () => {
    expect(messageProblems("k", "<b>{n}</b> خط", "<b>{n}</b> lines")).toEqual([]);
  });

  it("rejects tags that are not allowed and scripting", () => {
    expect(messageProblems("k", '<a href="x">y</a>', undefined)).toHaveLength(1);
    expect(messageProblems("k", "<b onclick=x>y</b>", undefined)).toHaveLength(1);
    expect(messageProblems("k", "<script>x</script>", undefined)).toHaveLength(1);
  });

  it("rejects different placeholders or tags from the source", () => {
    expect(messageProblems("k", "{m} lines", "{n} lines")).toHaveLength(1);
    expect(messageProblems("k", "lines", "{n} lines")).toHaveLength(1);
    expect(messageProblems("k", "<b>x</b>", "x")).toHaveLength(1);
  });
});

describe("chooseLocale", () => {
  const have = ["en", "fa", "pt-BR"];
  it("takes the first wish the page has, matching the full tag before the language", () => {
    expect(chooseLocale(["de", "pt-br", "fa"], have)).toBe("pt-BR");
    expect(chooseLocale(["fa-IR"], have)).toBe("fa");
    expect(chooseLocale([null, "", "FA"], have)).toBe("fa");
  });

  it("falls back when nothing matches", () => {
    expect(chooseLocale(["de", "ja"], have)).toBe("en");
    expect(chooseLocale([], have, "fa")).toBe("fa");
  });
});

describe("pseudoMessage", () => {
  it("changes the letters and keeps marks, tags and entities", () => {
    const text = pseudoMessage(
      "QUEUE &amp; <b>HOLD</b> {n, plural, one {# line} other {# lines}} {name}",
    );
    expect(text.startsWith("[")).toBe(true);
    expect(text).toContain("&amp;");
    expect(text).toContain("<b>");
    expect(text).toContain("{name}");
    expect(text).not.toContain("QUEUE");
    expect(formatMessage(text, { n: 3, name: "x" })).toContain("3 ");
    expect(placeholderNames(text).sort()).toEqual(["n", "name"]);
  });
});

// Every language file in the folder must be a faithful copy of the English table.
const files = import.meta.glob<{ meta: LocaleMeta; messages: Messages }>(
  "../../apps/web/src/i18n/locales/*.ts",
  { eager: true },
);

describe("language files", () => {
  const english = files["../../apps/web/src/i18n/locales/en.ts"]?.messages ?? {};

  it("has the English source table", () => {
    expect(Object.keys(english).length).toBeGreaterThan(100);
  });

  for (const [path, file] of Object.entries(files)) {
    const id = /\/([^/]+)\.ts$/.exec(path)?.[1] ?? "";
    describe(id, () => {
      it("is named after its tag and declares its direction", () => {
        expect(file.meta.id).toBe(id);
        expect(["ltr", "rtl"]).toContain(file.meta.dir);
        expect(file.meta.name.length).toBeGreaterThan(0);
      });

      it("uses only keys that exist in English", () => {
        const unknown = Object.keys(file.messages).filter((key) => !(key in english));
        expect(unknown).toEqual([]);
      });

      it("keeps every message safe and consistent with its English source", () => {
        const problems = Object.entries(file.messages).flatMap(([key, message]) =>
          messageProblems(key, message, english[key]),
        );
        expect(problems).toEqual([]);
      });
    });
  }
});

describe("languageChoices", () => {
  const en = { id: "en", name: "English", dir: "ltr" } as const;
  const fa = { id: "fa", name: "فارسی", dir: "rtl" } as const;
  const de = { id: "de", name: "Deutsch", dir: "ltr" } as const;

  it("offers nothing when English is the only language", () => {
    expect(languageChoices([en])).toEqual([]);
    expect(languageChoices([])).toEqual([]);
  });

  it("lists every language by its own name, in the order given", () => {
    expect(languageChoices([en, fa, de])).toEqual([
      { id: "en", name: "English", dir: "ltr" },
      { id: "fa", name: "فارسی", dir: "rtl" },
      { id: "de", name: "Deutsch", dir: "ltr" },
    ]);
  });

  it("lists a tag that appears twice once, and offers nothing if that leaves one language", () => {
    expect(languageChoices([en, fa, { ...fa, name: "Persian" }]).map((c) => c.id)).toEqual([
      "en",
      "fa",
    ]);
    expect(languageChoices([en, { ...en, name: "English (copy)" }])).toEqual([]);
  });
});
