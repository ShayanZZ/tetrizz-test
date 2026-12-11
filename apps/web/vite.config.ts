/**
 * Vite configuration for the browser app.
 *
 * Two build flavours share one source tree:
 * - default: a multi-file site in `dist/` (page, service worker, manifest, icons);
 * - `--mode single`: one self-contained `dist-single/TetriZZ.html` for quick testing on a
 *   phone, with no service worker, manifest or icons.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv, type Plugin } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import {
  connectSources,
  neverCacheHosts,
  networkConfigFromEnv,
  type NetworkConfig,
} from "./src/core/network-config";

const SINGLE_FILE_NAME = "TetriZZ.html";

/** Renames the emitted page so the single-file build keeps the name players already know. */
function renameSingleFileOutput(outDir: string): Plugin {
  let out = resolve(outDir);
  return {
    name: "tetrizz:rename-single-file",
    apply: "build",
    enforce: "post",
    // `--outDir` on the command line changes where Vite writes; follow it.
    configResolved(config) {
      out = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      renameSync(resolve(out, "index.html"), resolve(out, SINGLE_FILE_NAME));
    },
  };
}

/**
 * Removes the `crossorigin` attribute Vite adds to the emitted stylesheet link. The CSS is
 * served from the same origin, and with the attribute Chromium refuses to load it when the
 * page is opened from disk (`file://`), which would leave the page unstyled.
 */
function stripStylesheetCrossorigin(): Plugin {
  return {
    name: "tetrizz:strip-stylesheet-crossorigin",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler: (html) => html.replace(/(<link rel="stylesheet") crossorigin /g, "$1 "),
    },
  };
}

/**
 * Multi-file build only: the page needs nothing from outside its own origin except the network
 * hosts it is configured for. Swaps the Google Fonts links for the self-hosted `fonts.css` and
 * removes the CDN and Google hosts from the Content Security Policy. The single-file build keeps
 * both (it loads fonts and libraries from the internet).
 */
function selfContainedPageHead(): Plugin {
  const GOOGLE_FONTS =
    / {4}<link rel="preconnect" href="https:\/\/fonts\.googleapis\.com" \/>\s*<link\s+href="https:\/\/fonts\.googleapis\.com\/css2[^"]*"\s+rel="stylesheet"\s*\/>/;
  const csp: [string, string][] = [
    [
      "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net;",
      "script-src 'self' 'unsafe-inline';",
    ],
    [
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;",
      "style-src 'self' 'unsafe-inline';",
    ],
    ["font-src https://fonts.gstatic.com data:;", "font-src 'self';"],
  ];
  return {
    name: "tetrizz:self-contained-page-head",
    transformIndexHtml: {
      order: "pre",
      handler: (html) => {
        if (!GOOGLE_FONTS.test(html)) throw new Error("index.html: Google Fonts links not found");
        let next = html.replace(
          GOOGLE_FONTS,
          '    <link rel="stylesheet" href="./src/fonts/fonts.css" />',
        );
        for (const [from, to] of csp) {
          if (!next.includes(from)) throw new Error(`index.html: CSP part not found: ${from}`);
          next = next.replace(from, to);
        }
        return next;
      },
    },
  };
}

/**
 * A short fingerprint of everything the service worker serves (file names, and the contents of the
 * files whose names do not change) and of the worker's own code. Each build gets its own cache, and
 * two different builds never share one: a new build is downloaded next to the running one.
 */
const buildId = (parts: Array<string | Buffer>): string => {
  const hash = createHash("sha256");
  for (const part of parts) hash.update(part).update("\0");
  return hash.digest("hex").slice(0, 8);
};

/**
 * Adds the hashed script and stylesheet files to the service worker's pre-cached shell. Without
 * this the first offline visit has a page but no code, because the assets are only cached when a
 * later page load fetches them through the worker.
 */
function precacheBuiltAssets(outDir: string, network: NetworkConfig): Plugin {
  let out = resolve(outDir);
  return {
    name: "tetrizz:precache-built-assets",
    apply: "build",
    enforce: "post",
    configResolved(config) {
      out = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const swPath = resolve(out, "sw.js");
      const assets = readdirSync(resolve(out, "assets")).sort();
      const shell = ["./", "./index.html", "./manifest.json", "./icon-192.png", "./icon-512.png"];
      const list = [...shell, ...assets.map((name) => `./assets/${name}`)];
      const source = readFileSync(swPath, "utf8");
      const id = buildId([
        list.join("\n"),
        ...shell.slice(1).map((name) => readFileSync(resolve(out, name))),
        source,
      ]);
      const next = source
        .replace(/const APP_SHELL = \[[^\]]*\];/, `const APP_SHELL = ${JSON.stringify(list)};`)
        .replace(/const VERSION = "[^"]*";/, `const VERSION = "${version}-${id}";`)
        .replace(
          /const NEVER_CACHE = \[[^\]]*\];/,
          `const NEVER_CACHE = ${JSON.stringify(neverCacheHosts(network))};`,
        );
      if (
        !next.includes(JSON.stringify(list)) ||
        !next.includes(id) ||
        !next.includes(JSON.stringify(neverCacheHosts(network)))
      ) {
        throw new Error("sw.js: APP_SHELL, VERSION or NEVER_CACHE declaration not found");
      }
      writeFileSync(swPath, next);
    },
  };
}

/**
 * Writes the hosts the page may connect to into the Content Security Policy. The policy lives in
 * `index.html` as the token `__CONNECT_SRC__`, so no project address has to be kept in the source.
 */
function networkContentSecurityPolicy(network: NetworkConfig, cdn: boolean): Plugin {
  return {
    name: "tetrizz:network-csp",
    transformIndexHtml: {
      order: "pre",
      handler: (html) =>
        html.replace("__CONNECT_SRC__", connectSources(network, { cdn }).join(" ")),
    },
  };
}

const { version } = JSON.parse(
  readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
) as {
  version: string;
};

export default defineConfig(({ mode }) => {
  const single = mode === "single";
  const outDir = single ? "dist-single" : "dist";
  const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
  const network = networkConfigFromEnv(loadEnv(mode, repoRoot, "TETRIZZ_"));
  return {
    envDir: repoRoot,
    // Relative URLs let one build run from any path (GitHub Pages sub-paths, file://).
    base: "./",
    define: {
      __APP_VERSION__: JSON.stringify(version),
      __NETWORK_CONFIG__: JSON.stringify(network),
      __BUNDLED_LIBS__: JSON.stringify(!single),
    },
    publicDir: single ? false : "public",
    // Workers are built as classic scripts and inlined into the page: a module worker cannot start
    // from `file://`, which is how the single-file build is opened.
    worker: { format: "iife" },
    build: {
      outDir,
      emptyOutDir: true,
      rolldownOptions: {
        output: {
          // The Supabase client sits in a package folder named `dist`; give its chunk a clear name.
          chunkFileNames: (chunk: { facadeModuleId?: string | null; name: string }) =>
            chunk.facadeModuleId?.includes("/@supabase/supabase-js/")
              ? "assets/supabase-js-[hash].js"
              : "assets/[name]-[hash].js",
        },
      },
      // CSS is kept byte-for-byte until screenshot-gated cleanup replaces this.
      cssMinify: false,
    },
    plugins: single
      ? [
          networkContentSecurityPolicy(network, true),
          viteSingleFile(),
          renameSingleFileOutput(outDir),
        ]
      : [
          networkContentSecurityPolicy(network, false),
          selfContainedPageHead(),
          stripStylesheetCrossorigin(),
          precacheBuiltAssets(outDir, network),
        ],
  };
});
