import { describe, expect, it, vi } from "vitest";
import {
  loadMqtt,
  mqttApi,
  loadSupabase,
  type VendorDeps,
  type VendorWindow,
} from "../../apps/web/src/net/vendor-libs";

const SCRIPTS = {
  mqtt: "https://cdn.example/mqtt.js",
  supabase: "https://cdn.example/supabase.js",
};

function deps(over: Partial<VendorDeps> & { win?: VendorWindow } = {}) {
  const calls = { script: [] as string[], mqtt: 0, supabase: 0 };
  const d: VendorDeps = {
    bundled: false,
    win: {},
    scripts: () => SCRIPTS,
    loadScript: async (src) => void calls.script.push(src),
    importMqtt: async () => {
      calls.mqtt++;
      return { connect: () => "connected" };
    },
    importSupabase: async () => {
      calls.supabase++;
      return { createClient: () => "client" };
    },
    ...over,
  };
  return { d, calls };
}

describe("loading mqtt", () => {
  it("an existing global wins in both builds and nothing is loaded", async () => {
    const lib = { connect: () => "fake" };
    for (const bundled of [true, false]) {
      const { d, calls } = deps({ bundled, win: { mqtt: lib } });
      await loadMqtt(d);
      expect(d.win.mqtt).toBe(lib);
      expect(calls).toEqual({ script: [], mqtt: 0, supabase: 0 });
    }
  });

  it("bundled: imports the chunk and sets the global, no script is added", async () => {
    const { d, calls } = deps({ bundled: true });
    await loadMqtt(d);
    expect((d.win.mqtt as { connect: () => string }).connect()).toBe("connected");
    expect(calls).toEqual({ script: [], mqtt: 1, supabase: 0 });
  });

  it("single file: asks for the configured script and imports nothing", async () => {
    const { d, calls } = deps({ bundled: false });
    await loadMqtt(d);
    expect(calls).toEqual({ script: [SCRIPTS.mqtt], mqtt: 0, supabase: 0 });
  });

  it("bundled: takes the API from the default export when the module has no named connect", async () => {
    const api = { connect: () => "from default" };
    const { d } = deps({ bundled: true, importMqtt: async () => ({ default: api }) });
    await loadMqtt(d);
    expect(d.win.mqtt).toBe(api);
  });

  it("bundled: a module without any connect is an error that is swallowed", async () => {
    const { d } = deps({ bundled: true, importMqtt: async () => ({ default: {} }) });
    await expect(loadMqtt(d)).resolves.toBeUndefined();
    expect(d.win.mqtt).toBeUndefined();
    expect(() => mqttApi(null)).toThrow("Unexpected mqtt library API");
  });

  it("a global set while the import is running is not replaced", async () => {
    const winner = { connect: () => "other" };
    const win: VendorWindow = {};
    const { d } = deps({
      bundled: true,
      win,
      importMqtt: async () => {
        win.mqtt = winner;
        return { connect: () => "late" };
      },
    });
    await loadMqtt(d);
    expect(win.mqtt).toBe(winner);
  });

  it("a failed import is swallowed and leaves the global unset", async () => {
    const { d } = deps({
      bundled: true,
      importMqtt: () => Promise.reject(new Error("chunk missing")),
    });
    await expect(loadMqtt(d)).resolves.toBeUndefined();
    expect(d.win.mqtt).toBeUndefined();
  });

  it("a failed script load is swallowed", async () => {
    const { d } = deps({ loadScript: () => Promise.reject(new Error("offline")) });
    await expect(loadMqtt(d)).resolves.toBeUndefined();
    expect(d.win.mqtt).toBeUndefined();
  });
});

describe("loading supabase-js", () => {
  it("an existing global wins in both builds", async () => {
    const lib = { createClient: vi.fn() };
    for (const bundled of [true, false]) {
      const { d, calls } = deps({ bundled, win: { supabase: lib } });
      await loadSupabase(d);
      expect(d.win.supabase).toBe(lib);
      expect(calls).toEqual({ script: [], mqtt: 0, supabase: 0 });
    }
  });

  it("bundled: sets window.supabase.createClient from the chunk", async () => {
    const { d, calls } = deps({ bundled: true });
    await loadSupabase(d);
    expect((d.win.supabase as { createClient: () => string }).createClient()).toBe("client");
    expect(calls).toEqual({ script: [], mqtt: 0, supabase: 1 });
  });

  it("single file: asks for the configured script", async () => {
    const { d, calls } = deps({ bundled: false });
    await loadSupabase(d);
    expect(calls).toEqual({ script: [SCRIPTS.supabase], mqtt: 0, supabase: 0 });
  });

  it("a failed import leaves the global unset", async () => {
    const { d } = deps({
      bundled: true,
      importSupabase: () => Promise.reject(new Error("chunk missing")),
    });
    await expect(loadSupabase(d)).resolves.toBeUndefined();
    expect(d.win.supabase).toBeUndefined();
  });
});
