/**
 * The numbers the page writes for the player: clock times, dates, file sizes and ping. Digits, the
 * decimal mark and the units come from the language showing (`../i18n`); in English every one of
 * these is exactly what the page wrote before the string table. What is stored, sent or used in a
 * file name never goes through here.
 */
import { dateTexts, formatFixed, formatInt, tPlain } from "../i18n";

/** Minutes and seconds: `1:05`. */
export function fmtTime(ms: number): string {
  const s = Math.floor(ms / 1000);
  return formatInt(Math.floor(s / 60)) + ":" + formatInt(s % 60, 2);
}

/**
 * Minutes, seconds and tenths: `1:05.3` (seconds below ten get a leading zero). The time is
 * rounded to tenths first and only then split, so a time that rounds up to the next ten seconds
 * or the next minute carries over (`0:10.0`, `1:00.0`), never `0:010.0` or `0:60.0`.
 */
export function fmtTimeP(ms: number): string {
  const s = ms / 1000;
  let m = Math.floor(s / 60);
  let r = Number((s - m * 60).toFixed(1));
  if (r >= 60) {
    m += 1;
    r = 0;
  }
  return formatInt(m) + ":" + (r < 10 ? formatInt(0) : "") + formatFixed(r, 1);
}

/**
 * A saved date and time as `2026-12-02  14:05` (`dateSeparator` between year, month and day), or
 * `—` when the text is not a date. The digits and the calendar are the language's (Gregorian in
 * English, the Persian calendar in Persian unless its file says otherwise); the order and the
 * marks are the same in every language.
 */
export function fmtStamp(iso: string, dateSeparator: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  const t = dateTexts(d);
  return t.year + dateSeparator + t.month + dateSeparator + t.day + "  " + t.hour + ":" + t.minute;
}

/**
 * A size in bytes as `812 B`, `3.4 KB` or `1.25 MB`; the unit words are table texts. A size that
 * rounds up to 1024.0 KB is written in MB (`1.00 MB`).
 */
export function fmtSize(bytes: number): string {
  if (bytes < 1024) return tPlain("size.bytes", { n: formatInt(bytes) });
  const kilobytes = Number((bytes / 1024).toFixed(1));
  if (bytes < 1048576 && kilobytes < 1024) {
    return tPlain("size.kilobytes", { n: formatFixed(kilobytes, 1) });
  }
  return tPlain("size.megabytes", { n: formatFixed(bytes / 1048576, 2) });
}

/** A ping as `87ms`. */
export function pingText(ms: number): string {
  return tPlain("ping.ms", { n: formatInt(ms) });
}
