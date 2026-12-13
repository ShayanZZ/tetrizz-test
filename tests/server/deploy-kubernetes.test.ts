/**
 * The Helm chart (deploy/helm/tetrizz) and the `web` image have to agree with the server and with
 * the VPS front door. check_chart.py has Helm, kubeconform and kube-linter read the chart; this holds
 * what needs no tool and so runs everywhere: the schema against the server's own settings, and the
 * page-only Caddyfile against the one of the VPS stack.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string): string => readFileSync(join(__dirname, "..", "..", path), "utf8");
const CONFIG = read("apps/server/src/config.ts");
const SCHEMA = JSON.parse(read("deploy/helm/tetrizz/values.schema.json"));
const CHART_TEXT = ["server-configmap.yaml", "server-deployment.yaml"]
  .map((f) => read(`deploy/helm/tetrizz/templates/${f}`))
  .join("\n");

/** Every setting the server reads, with the range it accepts where it is a number. */
const serverSettings = new Set(
  [...CONFIG.matchAll(/\b(?:read|int|bool|hourOrOff)\(\s*"([A-Z][A-Z0-9_]+)"/g)].map((m) => m[1]!),
);
const ranges = new Map(
  [...CONFIG.matchAll(/\bint\(\s*"([A-Z0-9_]+)",\s*[^,]+?,\s*([\d_]+),\s*([\d_]+)\s*\)/g)].map(
    (m) => [m[1]!, [Number(m[2]!.replaceAll("_", "")), Number(m[3]!.replaceAll("_", ""))] as const],
  ),
);
const free: Record<string, { type?: string; minimum?: number; maximum?: number }> =
  SCHEMA.properties.server.properties.config.properties;

/** Settings the chart leaves to the server's own default on purpose. */
const LEFT_ALONE = new Set(["POD_ID", "SQLITE_PATH"]);

describe("the chart's schema and the server's settings", () => {
  it("knows the server's settings by name", () => {
    expect(serverSettings.size).toBeGreaterThan(40);
    expect(ranges.size).toBeGreaterThan(20);
  });

  it("offers in server.config only settings the server reads", () => {
    expect(Object.keys(free).filter((k) => !serverSettings.has(k))).toEqual([]);
  });

  it("gives every setting of the server a place: server.config, its own value, or left alone on purpose", () => {
    const placed = (name: string): boolean =>
      name in free ||
      LEFT_ALONE.has(name) ||
      new RegExp(`(^|\\s)${name}:|name: "?${name}"?`).test(CHART_TEXT) ||
      CHART_TEXT.includes(`"${name}"`);
    expect([...serverSettings].filter((k) => !placed(k))).toEqual([]);
  });

  it("does not offer in server.config a setting that has its own value (it would have two owners)", () => {
    const owned = [
      "HOST",
      "PORT",
      "TRUST_PROXY",
      "ALLOWED_ORIGINS",
      "DB_DRIVER",
      "DATABASE_URL",
      "DB_SCHEMA",
      "DB_POOL_MAX",
      "BACKPLANE",
      "REDIS_URL",
      "REDIS_KEY_PREFIX",
      "METRICS",
      "METRICS_TOKEN",
      "TELEGRAM_BOT_TOKEN",
      "TELEGRAM_CHAT_ID",
      "DISCORD_WEBHOOK_URL",
    ];
    expect(owned.filter((k) => k in free)).toEqual([]);
    for (const k of owned)
      expect(serverSettings.has(k), `${k} is not a setting of the server any more`).toBe(true);
  });

  it("has the server's own range for every number", () => {
    const wrong: string[] = [];
    for (const [name, spec] of Object.entries(free)) {
      const range = ranges.get(name);
      if (spec.type !== "integer" || !range) continue;
      if (spec.minimum !== range[0] || spec.maximum !== range[1])
        wrong.push(
          `${name}: schema ${spec.minimum}..${spec.maximum}, server ${range[0]}..${range[1]}`,
        );
    }
    expect(wrong).toEqual([]);
  });

  it("types the switches as booleans", () => {
    const switches = [...CONFIG.matchAll(/\bbool\(\s*"([A-Z_]+)"/g)].map((m) => m[1]!);
    expect(switches.length).toBeGreaterThan(3);
    expect(switches.filter((k) => k in free && free[k]!.type !== "boolean")).toEqual([]);
  });
});

/** The text between the braces of the first block that starts with `head`. */
const block = (file: string, head: string): string => {
  const start = file.indexOf(head);
  expect(start, `no "${head}" block`).toBeGreaterThanOrEqual(0);
  let depth = 0;
  for (let i = file.indexOf("{", start); i < file.length; i++) {
    if (file[i] === "{") depth++;
    if (file[i] === "}" && --depth === 0)
      return file
        .slice(file.indexOf("{", start) + 1, i)
        .replace(/\s+/g, " ")
        .trim();
  }
  throw new Error(`"${head}" is not closed`);
};

describe("the page-only Caddyfile and the VPS front door say the same about the page", () => {
  const edge = read("deploy/Caddyfile");
  const web = read("deploy/web/Caddyfile");

  it("sends the same security headers", () => {
    expect(block(web, "\theader {")).toBe(block(edge, "\theader {"));
  });

  it("refuses /metrics the same way", () => {
    expect(block(web, "handle @private")).toBe(block(edge, "handle @private"));
    expect(web).toContain("@private path /metrics /metrics/*");
  });

  it("serves the page with the same cache rules", () => {
    expect(block(web, "\thandle {\n\t\troot")).toBe(block(edge, "\thandle {\n\t\troot"));
  });

  it("listens on an unprivileged port with nothing to write: no admin API, no automatic HTTPS", () => {
    expect(web).toMatch(/^\t:8080 \{|^:8080 \{/m);
    expect(block(web, "{\n\tadmin off")).toContain("admin off");
    expect(block(web, "{\n\tadmin off")).toContain("auto_https off");
    expect(web).not.toMatch(/reverse_proxy/);
  });
});

describe("the web image", () => {
  const dockerfile = read("Dockerfile");
  const stage = dockerfile.slice(dockerfile.indexOf("AS web\n"));

  it("runs as a numeric user that is not root, on the port its Caddyfile listens on", () => {
    expect(stage).toMatch(/^USER (\d+):\d+$/m);
    expect(Number(/^USER (\d+)/m.exec(stage)![1])).toBeGreaterThan(0);
    expect(stage).toContain("EXPOSE 8080");
  });

  it("checks the address its Caddyfile answers, with a tool the image has", () => {
    expect(stage).toContain("http://127.0.0.1:8080/_health");
    expect(read("deploy/web/Caddyfile")).toContain("handle /_health");
    expect(stage).toMatch(/HEALTHCHECK[\s\S]*wget/);
  });

  it("ships the config.json its Caddyfile reads", () => {
    expect(stage).toContain("COPY deploy/web/config.json /etc/tetrizz/config.json");
    expect(read("deploy/web/Caddyfile")).toContain("root * /etc/tetrizz");
    expect(JSON.parse(read("deploy/web/config.json"))).toEqual({ server: { url: "/" } });
  });

  it("leaves the VPS stack on the front-door image, as before", () => {
    expect(read("compose.yaml")).toMatch(/target: edge/);
    expect(dockerfile).toMatch(/AS edge\nCOPY deploy\/Caddyfile \/etc\/caddy\/Caddyfile/);
  });
});
