/**
 * Handling presets: named sets of DAS, ARR and SDF.
 *
 * Pure logic only (no DOM, no storage), so it can be tested on its own. SDF is stored as the
 * factor itself and `null` stands for instant (∞), because Infinity does not survive JSON and a
 * factor stays valid if the option list is ever reordered.
 */

import { LIMITS } from "./limits";

/** The three handling settings a preset stores. */
export interface HandlingValues {
  /** Delayed Auto Shift in ms. */
  das: number;
  /** Auto Repeat Rate in ms, 0 = instant. */
  arr: number;
  /** Soft drop factor, `null` = instant. */
  sdf: number | null;
}

/** A named set of handling values. */
export interface HandlingPreset extends HandlingValues {
  name: string;
}

/** Allowed ranges of DAS and ARR. */
export const HANDLING_LIMITS = {
  das: LIMITS.das,
  arr: LIMITS.arr,
} as const;

/** Longest preset name, in characters. */
export const HANDLING_PRESET_NAME_MAX = 14;

/** Most presets a player can save. */
export const HANDLING_PRESET_MAX = 12;

/** Ships with the game. Cannot be deleted or overwritten; the names are reserved. */
export const BUILTIN_HANDLING_PRESETS: readonly HandlingPreset[] = [
  { name: "DEFAULT", das: 150, arr: 30, sdf: 4 },
  { name: "RELAXED", das: 190, arr: 60, sdf: 3 },
  { name: "FAST", das: 110, arr: 10, sdf: 6 },
  { name: "INSTANT", das: 90, arr: 0, sdf: null },
];

/** What saving a preset did, or why it was refused. */
export type SaveStatus = "added" | "updated" | "full" | "reserved";

function clampInt(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(n)));
}

/** Upper case letters, digits, space, underscore and dash only, one space at a time, 14 characters. */
export function sanitizePresetName(raw: unknown): string {
  return String(raw ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9 _-]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, HANDLING_PRESET_NAME_MAX)
    .trim();
}

/** Whether a built-in preset already has this name. */
export function isReservedName(name: string): boolean {
  return BUILTIN_HANDLING_PRESETS.some((p) => p.name === name);
}

/** SDF factor → index in the game's option list, or -1 when the game has no such option. */
export function sdfToIndex(sdf: number | null, sdfOpts: readonly number[]): number {
  return sdfOpts.indexOf(sdf === null ? Infinity : sdf);
}

/** Index in the game's option list → SDF factor (`null` = instant). */
export function indexToSdf(idx: number, sdfOpts: readonly number[]): number | null {
  const f = sdfOpts[idx];
  return f === undefined || f === Infinity ? null : f;
}

/**
 * Cleans one set of values from untrusted input. DAS and ARR are clamped to their range; an SDF
 * the game does not offer makes the whole set invalid (returns null) rather than guessing.
 */
export function normalizeHandling(v: unknown, sdfOpts: readonly number[]): HandlingValues | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.das !== "number" || !Number.isFinite(o.das)) return null;
  if (typeof o.arr !== "number" || !Number.isFinite(o.arr)) return null;
  const sdf = o.sdf === null ? null : typeof o.sdf === "number" ? o.sdf : undefined;
  if (sdf === undefined || sdfToIndex(sdf, sdfOpts) < 0) return null;
  return {
    das: clampInt(o.das, HANDLING_LIMITS.das.min, HANDLING_LIMITS.das.max),
    arr: clampInt(o.arr, HANDLING_LIMITS.arr.min, HANDLING_LIMITS.arr.max),
    sdf,
  };
}

/** Validates a stored or imported preset; null when its name or values are unusable. */
export function normalizePreset(v: unknown, sdfOpts: readonly number[]): HandlingPreset | null {
  if (!v || typeof v !== "object") return null;
  const name = sanitizePresetName((v as Record<string, unknown>).name);
  if (!name) return null;
  const values = normalizeHandling(v, sdfOpts);
  return values ? { name, ...values } : null;
}

/**
 * Reads the saved list. Anything that is not a valid preset is dropped, built-in names and repeated
 * names are ignored, and the list is cut to the maximum, so a damaged or hand-edited value cannot
 * break the screen.
 */
export function parseUserPresets(raw: string | null, sdfOpts: readonly number[]): HandlingPreset[] {
  let data: unknown;
  try {
    data = raw === null ? [] : JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const out: HandlingPreset[] = [];
  for (const item of data) {
    const p = normalizePreset(item, sdfOpts);
    if (!p || isReservedName(p.name) || out.some((q) => q.name === p.name)) continue;
    out.push(p);
    if (out.length >= HANDLING_PRESET_MAX) break;
  }
  return out;
}

/** The player's presets as the JSON text that is stored. */
export function serializeUserPresets(list: readonly HandlingPreset[]): string {
  return JSON.stringify(list.map((p) => ({ name: p.name, das: p.das, arr: p.arr, sdf: p.sdf })));
}

/** Adds the preset, or replaces the values of the one with the same name. Returns a new list. */
export function upsertPreset(
  list: readonly HandlingPreset[],
  preset: HandlingPreset,
): { list: HandlingPreset[]; status: SaveStatus } {
  if (isReservedName(preset.name)) return { list: list.slice(), status: "reserved" };
  const i = list.findIndex((p) => p.name === preset.name);
  if (i >= 0) {
    const next = list.slice();
    next[i] = { ...preset };
    return { list: next, status: "updated" };
  }
  if (list.length >= HANDLING_PRESET_MAX) return { list: list.slice(), status: "full" };
  return { list: [...list, { ...preset }], status: "added" };
}

/** The list without the preset of that name. */
export function removePreset(list: readonly HandlingPreset[], name: string): HandlingPreset[] {
  return list.filter((p) => p.name !== name);
}

/** Name of the first preset (built-ins first) whose values equal the current ones, or null. */
export function activePresetName(
  user: readonly HandlingPreset[],
  current: HandlingValues,
): string | null {
  const all = [...BUILTIN_HANDLING_PRESETS, ...user];
  const hit = all.find(
    (p) => p.das === current.das && p.arr === current.arr && p.sdf === current.sdf,
  );
  return hit ? hit.name : null;
}
