import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { normalizeNumberText, pseudoMessage } from "../../apps/web/src/core/i18n";
import { messages } from "../../apps/web/src/i18n/locales/en";
import {
  dateTexts,
  decimalMark,
  formatFixed,
  formatInt,
  formatNumber,
  formatTrimmed,
  readNumberText,
  useMessagesForTest,
} from "../../apps/web/src/i18n";
import { fmtSize, fmtStamp, fmtTime, fmtTimeP, pingText } from "../../apps/web/src/ui/format-text";

const web = resolve(__dirname, "../../apps/web/src");

// The code as it was before the numbers went through the language (copied, not imported).
const oldFmtTime = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
};
const oldFmtTimeP = (ms: number) => {
  const s = ms / 1000;
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return m + ":" + (r < 10 ? "0" : "") + r.toFixed(1);
};
const oldFmtSize = (b: number) => {
  if (b < 1024) return b + " B";
  if (b < 1048576) return (b / 1024).toFixed(1) + " KB";
  return (b / 1048576).toFixed(2) + " MB";
};
const oldDate = (iso: string, sep: string) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  const p = (n: number) => String(n).padStart(2, "0");
  return (
    d.getFullYear() +
    sep +
    p(d.getMonth() + 1) +
    sep +
    p(d.getDate()) +
    "  " +
    p(d.getHours()) +
    ":" +
    p(d.getMinutes())
  );
};

/** A repeatable list of numbers (no Math.random: a failure must be reproducible). */
function samples(count: number, max: number): number[] {
  let x = 123456789;
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    out.push((x / 4294967296) * max);
  }
  return out;
}

function pseudoTable(): Record<string, string> {
  return Object.fromEntries(Object.entries(messages).map(([k, v]) => [k, pseudoMessage(v)]));
}

beforeAll(() => {
  vi.stubGlobal("document", { documentElement: {}, querySelectorAll: () => [] });
});
afterAll(() => {
  vi.unstubAllGlobals();
});
afterEach(() => useMessagesForTest(null));

describe("numbers in English are what the page wrote before", () => {
  it("clock times", () => {
    const edges = [0, 1, 999, 1000, 59_999, 60_000, 599_999, 3_600_000, 5_999_999];
    for (const ms of [...edges, ...samples(3000, 7_200_000)]) {
      expect(fmtTime(ms)).toBe(oldFmtTime(ms));
    }
  });

  it("clock times with tenths: as before, except where the old code was wrong", () => {
    // The old code wrote 9.96 s as `0:010.0` and 59.96 s as `0:60.0`; those two cases (and only
    // those) now carry over. Everything else is compared with the old code.
    const wasWrong = (ms: number) => {
      const s = ms / 1000;
      const r = s - Math.floor(s / 60) * 60;
      const rounded = Number(r.toFixed(1));
      return rounded >= 60 || (r < 10 && rounded >= 10);
    };
    const edges = [0, 9_900, 9_940, 9_949, 9_950, 9_960, 9_999, 10_000, 59_940, 60_000, 125_300];
    let wrong = 0;
    for (const ms of [...edges, ...samples(3000, 600_000)]) {
      if (wasWrong(ms)) {
        wrong += 1;
        expect(oldFmtTimeP(ms)).toMatch(/:0\d\d\.\d$|:60\.0$/);
        continue;
      }
      expect(fmtTimeP(ms)).toBe(oldFmtTimeP(ms));
    }
    expect(wrong).toBeGreaterThan(0);
  });

  it("a time that rounds up carries into the next ten seconds or minute", () => {
    expect(oldFmtTimeP(9_960)).toBe("0:010.0");
    expect(fmtTimeP(9_960)).toBe("0:10.0");
    expect(fmtTimeP(9_999)).toBe("0:10.0");
    expect(fmtTimeP(9_940)).toBe("0:09.9");
    expect(fmtTimeP(59_960)).toBe("1:00.0");
    expect(fmtTimeP(59_999)).toBe("1:00.0");
    expect(fmtTimeP(119_960)).toBe("2:00.0");
    expect(fmtTimeP(60_000)).toBe("1:00.0");
    expect(fmtTimeP(0)).toBe("0:00.0");
    // Never a third digit in the seconds and never 60 seconds, over a whole range of times.
    for (let ms = 0; ms < 300_000; ms += 7) {
      expect(fmtTimeP(ms)).toMatch(/^\d+:[0-5]\d\.\d$/);
    }
  });

  it("file sizes, with no grouping at the edges; 1024.0 KB is written as MB", () => {
    const edges = [0, 1, 1023, 1024, 1536, 1_048_524, 1_048_576, 1_572_864, 5_000_000];
    for (const b of [...edges, ...samples(3000, 4_000_000).map(Math.floor)]) {
      if (oldFmtSize(b).startsWith("1024.0 KB")) {
        expect(fmtSize(b)).toBe("1.00 MB");
        continue;
      }
      expect(fmtSize(b)).toBe(oldFmtSize(b));
    }
    expect(oldFmtSize(1_048_575)).toBe("1024.0 KB");
    expect(fmtSize(1_048_575)).toBe("1.00 MB");
    expect(fmtSize(1_048_525)).toBe("1.00 MB");
    expect(fmtSize(1_048_524)).toBe("1023.9 KB");
  });

  it("dates and times of day", () => {
    const isos = [
      "2026-12-02T14:05:09.000Z",
      "2026-01-01T00:00:00.000Z",
      "2026-12-31T23:59:59.999Z",
      "2024-02-29T12:30:00.000Z",
    ];
    for (const iso of isos) {
      expect(fmtStamp(iso, "-")).toBe(oldDate(iso, "-"));
      expect(fmtStamp(iso, "/")).toBe(oldDate(iso, "/"));
    }
    expect(fmtStamp("not a date", "-")).toBe("—");
  });

  it("decimals match toFixed, ties included", () => {
    const ties = Array.from({ length: 400 }, (_, i) => i / 8);
    for (const v of [...ties, ...samples(5000, 100)]) {
      expect(formatFixed(v, 1)).toBe(v.toFixed(1));
      expect(formatFixed(v, 2)).toBe(v.toFixed(2));
    }
    // Values whose shortest text looks like a tie (9.95, 1.005) but whose double is not one:
    // toFixed and Intl disagree on these, and the page keeps toFixed's answer.
    for (let k = 0; k <= 20000; k++) {
      expect(formatFixed(k / 1000, 2)).toBe((k / 1000).toFixed(2));
      expect(formatFixed(k / 100, 1)).toBe((k / 100).toFixed(1));
    }
    expect(formatFixed(9.95, 1)).toBe("9.9");
    expect(formatFixed(1.005, 2)).toBe("1.00");
    expect(formatFixed(0, 2)).toBe("0.00");
    expect(formatFixed(0, 1)).toBe("0.0");
  });

  it("scores match toLocaleString(en-US); counts have no grouping", () => {
    for (const v of [
      0,
      7,
      999,
      1000,
      12345,
      1234567,
      99999999,
      ...samples(2000, 1e9).map(Math.round),
    ]) {
      expect(formatNumber(v)).toBe(v.toLocaleString("en-US"));
      expect(formatInt(v)).toBe(String(v));
    }
    expect(formatInt(7, 2)).toBe("07");
    expect(pingText(87)).toBe("87ms");
  });
});

describe("numbers follow the language", () => {
  it("a language with its own digits writes every number in them", () => {
    useMessagesForTest(messages as never, { id: "en", numberingSystem: "arabext" });
    const ascii = /[0-9]/;
    expect(formatInt(1234)).not.toMatch(ascii);
    expect(formatNumber(1234567)).not.toMatch(ascii);
    expect(fmtTime(65_000)).not.toMatch(ascii);
    expect(fmtTime(65_000)).toContain(":");
    expect(fmtTimeP(65_300)).not.toMatch(ascii);
    expect(fmtStamp("2026-12-02T14:05:09.000Z", "-")).not.toMatch(ascii);
    expect(fmtSize(2048)).not.toMatch(ascii);
    expect(pingText(87)).not.toMatch(ascii);
  });

  it("the unit words come from the table and change in the test language", () => {
    useMessagesForTest(pseudoTable());
    for (const text of [fmtSize(10), fmtSize(2048), fmtSize(3_000_000), pingText(50)]) {
      expect(text).toContain("[");
      expect(text).not.toMatch(/\b(B|KB|MB)\b/);
    }
    expect(pingText(50)).not.toContain("ms");
  });

  it("English comes back exactly", () => {
    useMessagesForTest(messages as never, { id: "en", numberingSystem: "arabext" });
    useMessagesForTest(null);
    expect(fmtTime(65_000)).toBe("1:05");
    expect(fmtSize(2048)).toBe("2.0 KB");
    expect(pingText(87)).toBe("87ms");
    expect(formatNumber(1234567)).toBe("1,234,567");
  });
});

describe("the page no longer writes numbers its own way", () => {
  const read = (path: string) => readFileSync(resolve(web, path), "utf8");
  const shown = [
    "ui/menus.ts",
    "ui/settings.ts",
    "game/game.ts",
    "versus/rounds.ts",
    "versus/stations.ts",
    "replay/replay.ts",
    "net/online-lobby.ts",
  ];

  it("no score is written with a fixed English locale", () => {
    for (const file of shown) expect(read(file), file).not.toContain("toLocaleString");
  });

  it("no unit or ping word is glued to a number in code", () => {
    for (const file of shown) {
      const text = read(file);
      expect(text, file).not.toMatch(/\+\s*"ms/);
      expect(text, file).not.toMatch(/"\s?(KB|MB)"/);
      expect(text, file).not.toMatch(/\+\s*" (B|KB|MB)"/);
    }
  });

  it("the size and ping texts exist in the table", () => {
    for (const key of ["size.bytes", "size.kilobytes", "size.megabytes", "ping.ms"]) {
      expect(key in messages).toBe(true);
    }
  });
});

describe("dates follow the language's calendar and digits", () => {
  // A local time on purpose: the page shows local time, so the test must not depend on the zone.
  const stamp = new Date(2026, 11, 2, 14, 5, 9).toISOString();

  it("English is Gregorian with the same text as before", () => {
    expect(fmtStamp(stamp, "-")).toBe("2026-12-02  14:05");
    expect(fmtStamp(stamp, "/")).toBe("2026/12/02  14:05");
    expect(fmtStamp(new Date(2026, 0, 1, 0, 0).toISOString(), "-")).toBe("2026-01-01  00:00");
    expect(dateTexts(new Date(2026, 11, 2, 9, 7))).toEqual({
      year: "2026",
      month: "12",
      day: "02",
      hour: "09",
      minute: "07",
    });
  });

  it("a language file can name its calendar; the order and marks stay", () => {
    useMessagesForTest(messages as never, { id: "en", calendar: "persian" });
    expect(fmtStamp(stamp, "/")).toBe("1405/09/11  14:05");
    useMessagesForTest(messages as never, {
      id: "en",
      calendar: "persian",
      numberingSystem: "arabext",
    });
    expect(fmtStamp(stamp, "/")).toBe("۱۴۰۵/۰۹/۱۱  ۱۴:۰۵");
  });

  it("Persian uses the Persian calendar and its digits unless its file says otherwise", () => {
    useMessagesForTest(messages as never, { id: "fa" });
    expect(fmtStamp(stamp, "/")).toBe("۱۴۰۵/۰۹/۱۱  ۱۴:۰۵");
    useMessagesForTest(messages as never, { id: "fa", calendar: "gregory" });
    expect(fmtStamp(stamp, "/")).toBe("۲۰۲۶/۱۲/۰۲  ۱۴:۰۵");
  });

  it("midnight is 00 and a calendar the browser does not know falls back", () => {
    expect(dateTexts(new Date(2026, 5, 1, 0, 3)).hour).toBe("00");
    useMessagesForTest(messages as never, { id: "en", calendar: "no-such-calendar" });
    expect(fmtStamp(stamp, "-")).toBe("2026-12-02  14:05");
  });
});

describe("stepper values and typed numbers", () => {
  it("formatTrimmed matches the old trimN in English", () => {
    const oldTrim = (n: number, d: number) => parseFloat(n.toFixed(d)).toString();
    for (const v of [0, 1, 0.02, 0.001, 0.0125, 60, 600, 10.8, 1.5, 0.25, 9.95, 1.005, 2]) {
      for (const d of [1, 2, 3, 4]) expect(formatTrimmed(v, d)).toBe(oldTrim(v, d));
    }
    for (const v of samples(3000, 12)) {
      expect(formatTrimmed(v, 2)).toBe(oldTrim(v, 2));
      expect(formatTrimmed(v, 3)).toBe(oldTrim(v, 3));
    }
    for (const v of [0, 1, 7, 100, 133]) expect(formatTrimmed(v, 3)).toBe(String(v));
  });

  it("a language with its own digits writes stepper values in them", () => {
    useMessagesForTest(messages as never, { id: "en", numberingSystem: "arabext" });
    expect(formatTrimmed(133, 3)).toBe("۱۳۳");
    expect(formatTrimmed(0.02, 3)).toBe("۰٫۰۲");
    expect(decimalMark()).toBe("٫");
    expect(formatTrimmed(600, 4)).not.toMatch(/[0-9]/);
  });

  it("typed numbers are read in any digits and the language's decimal mark", () => {
    expect(normalizeNumberText("12")).toBe("12");
    expect(normalizeNumberText("۱۲٫۵")).toBe("12.5");
    expect(normalizeNumberText("١٢٫٥")).toBe("12.5");
    expect(normalizeNumberText("१२")).toBe("12");
    expect(normalizeNumberText("１２")).toBe("12");
    expect(normalizeNumberText("\u200f۱۲\u200e")).toBe("12");
    expect(normalizeNumberText("۱٬۵۰۰")).toBe("1500");
    expect(normalizeNumberText("−5")).toBe("-5");
    expect(normalizeNumberText("abc")).toBe("abc");
    // A comma is a decimal mark only where the language says so.
    expect(normalizeNumberText("1,5")).toBe("1,5");
    expect(normalizeNumberText("1,5", ",")).toBe("1.5");
    expect(parseFloat(normalizeNumberText("1,500"))).toBe(1);
  });

  it("every digit script in the table is a run of ten digits", () => {
    const zeros = [
      0x0660, 0x06f0, 0x07c0, 0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6,
      0x0d66, 0x0e50, 0x0ed0, 0x0f20, 0x1040, 0x17e0, 0x1810, 0xff10,
    ];
    for (const zero of zeros) {
      for (let d = 0; d < 10; d++) {
        const ch = String.fromCodePoint(zero + d);
        expect(ch).toMatch(/^\p{Nd}$/u);
        expect(normalizeNumberText(ch)).toBe(String(d));
      }
    }
  });

  it("what is typed in the language's digits is read back, and what is shown is read back", () => {
    useMessagesForTest(messages as never, { id: "en", numberingSystem: "arabext" });
    for (const v of [0, 7, 133, 0.02, 1.5, 600, 0.0125]) {
      const shown = formatTrimmed(v, 4);
      expect(parseFloat(readNumberText(shown))).toBe(v);
    }
    expect(parseInt(readNumberText(" ۱۲ "), 10)).toBe(12);
  });

  it("the stepper code writes its values through the language", () => {
    for (const file of [
      "ui/settings.ts",
      "practice/snapshot.ts",
      "versus/lobby.ts",
      "ui/controls.ts",
    ]) {
      const text = readFileSync(resolve(web, file), "utf8");
      expect(text, file).toMatch(/\bformatTrimmed\b/);
    }
    const controls = readFileSync(resolve(web, "ui/controls.ts"), "utf8");
    expect(controls).not.toContain("Enter a number between");
    expect(controls).toContain("readNumberText(inp.value)");
    expect(controls).not.toMatch(/inp\.value = String\(/);
    expect(messages["edit.rangeDecimal"]).toBe("Allowed: {min} to {max}, up to {digits} decimals");
    expect(messages["edit.rangeWhole"]).toBe("Allowed: whole numbers from {min} to {max}");
    expect(messages["edit.notSaved"]).toBe("Not saved. {rule}");
  });
});
