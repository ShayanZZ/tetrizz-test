import { log } from "../core/logger";

/** The two browser libraries the online lobby needs, as globals (`window.mqtt`, `window.supabase`). */
export interface VendorWindow {
  mqtt?: unknown;
  supabase?: unknown;
}

/** What is needed to load the MQTT and Supabase libraries. */
export interface VendorDeps {
  /** True when the libraries are part of the build (multi-file site), false when a CDN script is used. */
  bundled: boolean;
  win: VendorWindow;
  scripts: () => { mqtt: string; supabase: string };
  loadScript: (src: string) => Promise<unknown>;
  importMqtt: () => Promise<unknown>;
  importSupabase: () => Promise<{ createClient: unknown }>;
}

/**
 * The bundled mqtt package is a CommonJS module, so its chunk can expose the API on the `default`
 * export instead of as named exports; the page's code expects `window.mqtt.connect`.
 */
export function mqttApi(ns: unknown): unknown {
  const mod = ns as { connect?: unknown; default?: { connect?: unknown } } | null;
  if (mod && typeof mod.connect === "function") return mod;
  if (mod && mod.default && typeof mod.default.connect === "function") return mod.default;
  throw new Error("Unexpected mqtt library API.");
}

/**
 * Makes `window.mqtt` exist. A global that is already there always wins (the test harness and a page
 * that loaded the library itself rely on this). Failure is logged, never thrown: the caller checks
 * the global.
 */
export async function loadMqtt(d: VendorDeps): Promise<void> {
  if (d.win.mqtt) return;
  try {
    if (d.bundled) {
      const lib = mqttApi(await d.importMqtt());
      if (!d.win.mqtt) d.win.mqtt = lib;
    } else {
      await d.loadScript(d.scripts().mqtt);
    }
  } catch (e) {
    log.debug("net/vendor-libs.loadMqtt", e);
  }
}

/** Makes `window.supabase.createClient` exist; same rules as `loadMqtt`. */
export async function loadSupabase(d: VendorDeps): Promise<void> {
  if (d.win.supabase) return;
  try {
    if (d.bundled) {
      const { createClient } = await d.importSupabase();
      if (!d.win.supabase) d.win.supabase = { createClient };
    } else {
      await d.loadScript(d.scripts().supabase);
    }
  } catch (e) {
    log.debug("net/vendor-libs.loadSupabase", e);
  }
}
