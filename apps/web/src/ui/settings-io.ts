// @ts-nocheck
/**
 * Options screen extras: handling presets, per-group reset to defaults, and the settings file
 * (export / import). The rules live in core/handling-presets.ts and core/settings-file.ts; this
 * file only connects them to the page.
 *
 * Presets are saved straight away (like the touch layout presets). Applying a preset and resetting
 * a group change the Options values but, like every other Options change, are only kept when the
 * person presses SAVE; leaving with BACK and discarding undoes them. Importing a file replaces the
 * saved settings at once, after a confirmation.
 */
import { DEFAULTS, SDF_OPTS, configState } from "../core/config";
import { escapeHtml } from "../core/escape";
import {
  BUILTIN_HANDLING_PRESETS,
  HANDLING_PRESET_MAX,
  activePresetName,
  indexToSdf,
  removePreset,
  sanitizePresetName,
  sdfToIndex,
  parseUserPresets,
  serializeUserPresets,
  upsertPreset,
} from "../core/handling-presets";
import { log } from "../core/logger";
import { perfState } from "../core/metrics";
import {
  SETTINGS_FILE_KEYS,
  SETTINGS_FILE_MAX_BYTES,
  buildSettingsFile,
  parseSettingsFile,
  settingsFileErrorKey,
} from "../core/settings-file";
import { storage } from "../core/storage";
import { game } from "../game/state";
import { t, tPlain } from "../i18n";
import { bindingsState, loadBindings, rebuildReverse } from "../input/bindings";
import {
  loadTouchOrder,
  loadTouchPresets,
  renderTouchBars,
  renderTouchEditor,
  renderTouchPresets,
} from "../input/touch";
import { applyColorTheme } from "../render/theme";
import { drawHold, drawNexts, drawThemePreview, invalidateCellCache } from "../render/render";
import { $ } from "./layout";
import { render } from "./screens";
import {
  loadSettings,
  optsDirty,
  refreshOpts,
  renderBindLists,
  setTheme,
  settingsState,
  showEditNote,
  snapOpts,
  syncToggles,
  updateVolUI,
} from "./settings";
import { askConfirm } from "./confirm";
import { syncMuteTitle } from "./mute-title";
import { presetLabel } from "./option-labels";

const PRESETS_KEY = "tetris_handling_presets";

/** The handling presets the player saved; the built-in ones are not kept here. */
export const handlingState = { user: [] };

/* ---------- handling presets ---------- */

/** Reads the saved handling presets, dropping entries that are not valid. */
export function loadHandlingPresets() {
  let raw = null;
  try {
    raw = storage.get(PRESETS_KEY);
  } catch (_) {
    log.debug("ui/settings-io.loadHandlingPresets", _);
  }
  handlingState.user = parseUserPresets(raw, SDF_OPTS);
}

function saveHandlingPresets() {
  try {
    storage.set(PRESETS_KEY, serializeUserPresets(handlingState.user));
  } catch (_) {
    log.debug("ui/settings-io.saveHandlingPresets", _);
  }
}

function currentHandling() {
  return {
    das: configState.DAS,
    arr: configState.ARR,
    sdf: indexToSdf(configState.sdfIdx, SDF_OPTS),
  };
}

/** The tooltip of a preset chip. The numbers go in as text so the English reads as it always did. */
function describePreset(p) {
  return tPlain("handling.presetTip", {
    das: String(p.das),
    arr: String(p.arr),
    sdf: p.sdf === null ? "∞" : "×" + p.sdf,
  });
}

/**
 * Draws the preset chips, built-in and saved, into every preset list and marks the one that matches
 * the current handling.
 */
export function renderHandlingPresets() {
  const lists = document.querySelectorAll(".hp-list");
  if (!lists.length) return;
  const active = activePresetName(handlingState.user, currentHandling());
  const chip = (p, deletable) =>
    '<span class="tp-chip hp-chip' +
    (p.name === active ? " active" : "") +
    '"><button type="button" class="hp-apply" data-name="' +
    escapeHtml(p.name) +
    '" title="' +
    escapeHtml(describePreset(p)) +
    '">' +
    escapeHtml(presetLabel(p.name)) +
    "</button>" +
    (deletable
      ? '<button type="button" class="hp-del" data-name="' +
        escapeHtml(p.name) +
        '" title="' +
        escapeHtml(tPlain("handling.deleteTip")) +
        '">×</button>'
      : "") +
    "</span>";
  const html =
    BUILTIN_HANDLING_PRESETS.map((p) => chip(p, false)).join("") +
    handlingState.user.map((p) => chip(p, true)).join("");
  lists.forEach((el) => {
    el.innerHTML = html;
  });
}

/** Sets DAS, ARR and soft drop speed from the preset called `name`. */
export function applyHandlingPreset(name) {
  const p = [...BUILTIN_HANDLING_PRESETS, ...handlingState.user].find((x) => x.name === name);
  if (!p) return;
  const idx = sdfToIndex(p.sdf, SDF_OPTS);
  if (idx < 0) return;
  configState.DAS = p.das;
  configState.ARR = p.arr;
  configState.sdfIdx = idx;
  refreshOpts();
  showEditNote(tPlain("handling.applied", { name: presetLabel(p.name) }));
}

function nextFreeName() {
  for (let i = 1; i <= HANDLING_PRESET_MAX + 1; i++) {
    const n = "SET " + i;
    if (!handlingState.user.some((p) => p.name === n)) return n;
  }
  return "SET";
}

/**
 * Saves the current handling under the name typed beside `btn`, or under the next free name, and
 * says why when it cannot.
 */
export function saveHandlingPreset(btn) {
  const row = btn.closest(".tp-saverow");
  const inp = row && row.querySelector(".hp-name");
  const name = sanitizePresetName(inp && inp.value) || nextFreeName();
  const r = upsertPreset(handlingState.user, { name, ...currentHandling() });
  if (r.status === "reserved") {
    showEditNote(tPlain("handling.builtIn", { name }));
    return;
  }
  if (r.status === "full") {
    showEditNote(tPlain("handling.full", { max: String(HANDLING_PRESET_MAX) }));
    return;
  }
  handlingState.user = r.list;
  saveHandlingPresets();
  renderHandlingPresets();
  document.querySelectorAll(".hp-name").forEach((i) => {
    i.value = "";
  });
  showEditNote(tPlain(r.status === "updated" ? "handling.updated" : "handling.saved", { name }));
}

/** Removes a saved handling preset. */
export function deleteHandlingPreset(name) {
  handlingState.user = removePreset(handlingState.user, name);
  saveHandlingPresets();
  renderHandlingPresets();
}

/* ---------- reset a group to defaults ---------- */

const GROUP_RESET = {
  handling: {
    titleKey: "options.handling",
    run() {
      configState.DAS = DEFAULTS.das;
      configState.ARR = DEFAULTS.arr;
      configState.sdfIdx = DEFAULTS.sdf;
    },
  },
  audio: {
    titleKey: "options.audio",
    run() {
      game.volume = 80;
      game.musicVolume = 50;
    },
  },
  effects: {
    titleKey: "options.effects",
    run() {
      configState.fxStrength = DEFAULTS.fx;
      configState.clearFx = DEFAULTS.clearFx;
      configState.boardFlash = DEFAULTS.boardFlash;
      bindingsState.bgEnabled = true;
    },
  },
  display: {
    titleKey: "options.display",
    run() {
      configState.gridVis = DEFAULTS.grid;
      configState.blockShape = "rounded";
      configState.blockStyle = "matt";
      configState.colorTheme = "classic";
      bindingsState.ghostMode = "gray";
      bindingsState.ghostOpacity = 50;
    },
  },
  motion: {
    titleKey: "options.motion",
    run() {
      configState.motion = "auto";
      perfState.adaptive = true;
    },
  },
};

/** Same redraw the Options screen does when it restores a snapshot. */
function refreshAll() {
  applyColorTheme(configState.colorTheme);
  invalidateCellCache();
  syncToggles();
  refreshOpts();
  updateVolUI();
  drawHold();
  drawNexts();
  drawThemePreview();
  render();
  const snd = $("sndBtn");
  if (snd) {
    snd.classList.toggle("muted", game.muted);
    syncMuteTitle();
  }
}

/** Puts one section of the options back to its defaults. */
export function resetGroup(id) {
  const g = GROUP_RESET[id];
  if (!g) return;
  g.run();
  refreshAll();
  showEditNote(tPlain("options.groupReset", { group: tPlain(g.titleKey) }));
}

/* ---------- settings file ---------- */

function downloadText(text, filename) {
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 1500);
}

function readSaved(key) {
  try {
    return storage.get(key);
  } catch (_) {
    log.debug("ui/settings-io.readSaved", _);
    return null;
  }
}

/** Downloads the saved settings as a dated JSON file. */
export function exportSettings() {
  const file = buildSettingsFile(readSaved);
  const d = new Date();
  const stamp =
    d.getFullYear() +
    "-" +
    String(d.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(d.getDate()).padStart(2, "0");
  downloadText(JSON.stringify(file, null, 2), "tetrizz-settings-" + stamp + ".json");
  showEditNote(tPlain(optsDirty() ? "settingsFile.exportedUnsaved" : "settingsFile.exported"));
}

function applyImport(entries) {
  try {
    for (const key of SETTINGS_FILE_KEYS) {
      if (key in entries) storage.set(key, entries[key]);
    }
  } catch (_) {
    log.warn("ui/settings-io.applyImport", _);
    showEditNote(tPlain("settingsFile.importFailed"));
    return;
  }
  loadSettings();
  bindingsState.bindings = loadBindings();
  rebuildReverse();
  loadTouchOrder();
  loadTouchPresets();
  loadHandlingPresets();
  const theme = readSaved("tetris_theme");
  if (theme === "light" || theme === "dark") setTheme(theme);
  refreshAll();
  renderBindLists();
  renderTouchBars();
  renderTouchEditor();
  renderTouchPresets();
  renderHandlingPresets();
  settingsState.optsSnapshot = snapOpts();
  showEditNote(tPlain("settingsFile.imported"));
}

async function onSettingsFile(file) {
  const fail = (key) => askConfirm(t(key), tPlain("common.ok"), () => {}, { hideCancel: true });
  if (file.size > SETTINGS_FILE_MAX_BYTES) return fail(settingsFileErrorKey("too-large"));
  let text;
  try {
    text = await file.text();
  } catch (_) {
    log.debug("ui/settings-io.onSettingsFile", _);
    return fail("settingsFile.unreadable");
  }
  const r = parseSettingsFile(text);
  if (!r.ok) return fail(settingsFileErrorKey(r.error));
  const extra = r.skipped ? "<br>" + t("settingsFile.skipped", { n: String(r.skipped) }) : "";
  askConfirm(
    t("settingsFile.importConfirm", {
      file: file.name,
      groups: r.groups.map((key) => tPlain(key)).join(t("settingsFile.listSeparator")),
    }) + extra,
    tPlain("options.import"),
    () => applyImport(r.entries),
  );
}

function settingsFileInput() {
  let el = document.getElementById("settingsFileInput");
  if (!el) {
    el = document.createElement("input");
    el.type = "file";
    el.id = "settingsFileInput";
    el.accept = ".json,application/json";
    el.hidden = true;
    el.addEventListener("change", () => {
      const f = el.files && el.files[0];
      el.value = "";
      if (f) onSettingsFile(f);
    });
    document.body.appendChild(el);
  }
  return el;
}

/** Asks the player for a settings file to import. */
export function importSettings() {
  settingsFileInput().click();
}

/* ---------- click routing (called from the screens click handler) ---------- */

/** Handles the buttons this file owns. Returns true when `el` was one of them. */
export function handleSettingsIoClick(el) {
  const c = el.classList;
  if (c.contains("hp-apply")) {
    applyHandlingPreset(el.dataset.name);
    return true;
  }
  if (c.contains("hp-del")) {
    const nm = el.dataset.name;
    askConfirm(t("handling.deleteConfirm", { name: nm }), tPlain("common.delete"), () =>
      deleteHandlingPreset(nm),
    );
    return true;
  }
  if (c.contains("hp-save")) {
    saveHandlingPreset(el);
    return true;
  }
  if (c.contains("grp-reset")) {
    resetGroup(el.dataset.grp);
    return true;
  }
  if (c.contains("sf-export")) {
    exportSettings();
    return true;
  }
  if (c.contains("sf-import")) {
    importSettings();
    return true;
  }
  return false;
}
