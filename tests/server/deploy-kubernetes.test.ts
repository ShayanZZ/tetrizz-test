/**
 * The Helm chart (deploy/helm/tetrizz) and the `web` image have to agree with the server and with
 * the VPS front door. check_chart.py has Helm, kubeconform and kube-linter read the chart; this holds
 * what needs no tool and so runs everywhere: the schema against the server's own settings, and the
 * page-only Caddyfile against the one of the VPS stack.
 */
import { existsSync, readFileSync } from "node:fs";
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
const LEFT_ALONE = new Set(["POD_ID"]);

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
      "SQLITE_PATH",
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

describe("the chart's page, routes and autoscaling agree with the images and the server", () => {
  const values = read("deploy/helm/tetrizz/values.yaml");
  const template = (f: string): string => read(`deploy/helm/tetrizz/templates/${f}`);
  const routes = ["ingress.yaml", "httproute.yaml"].map(template).join("\n");
  const caddy = read("deploy/web/Caddyfile");
  const dockerfile = read("Dockerfile");
  const webStage = dockerfile.slice(dockerfile.indexOf("AS web\n"));

  it("runs the page pods on the port, the user and the health path of the web image", () => {
    expect(values).toMatch(/^web:[\s\S]*?^ {2}port: 8080$/m);
    expect(caddy).toMatch(/^:8080 \{/m);
    expect(values).toMatch(/^ {4}runAsUser: 65532$/m);
    expect(webStage).toMatch(/^USER 65532:65532$/m);
    expect(template("web-deployment.yaml")).toContain("path: /_health");
    expect(caddy).toContain("handle /_health");
  });

  it("starts the page with the config.json the image itself ships", () => {
    const shipped = JSON.parse(read("deploy/web/config.json"));
    const text = values.slice(values.indexOf("\n  config:\n    server:"));
    expect(text).toMatch(/^ {2}config:\n {4}server:\n {6}url: \/$/m);
    expect(shipped).toEqual({ server: { url: "/" } });
    expect(template("web-deployment.yaml")).toContain("mountPath: /etc/tetrizz");
    expect(caddy).toContain("root * /etc/tetrizz");
  });

  it("names the images the release workflow publishes", () => {
    const release = read(".github/workflows/release.yml");
    expect(release).toContain("image: [server, web]");
    expect(release).toContain("/tetrizz-${{ matrix.image }}");
    expect(values).toContain("repository: ghcr.io/shayanzz/tetrizz-server");
    expect(values).toContain("repository: ghcr.io/shayanzz/tetrizz-web");
  });

  it("routes to the room server the paths that the VPS front door sends it, and not /metrics or /readyz", () => {
    const edge = read("deploy/Caddyfile");
    for (const path of ["/ws", "/api/v1", "/healthz"]) {
      expect(edge, `${path} is not routed by the VPS front door`).toContain(`handle ${path}`);
      expect(routes, `${path} is not routed by the chart`).toContain(path);
    }
    expect(routes).not.toMatch(/\/metrics|\/readyz/);
  });

  it("matches /healthz exactly in both kinds of route", () => {
    expect(template("ingress.yaml")).toContain('"/healthz" "type" "Exact"');
    expect(template("httproute.yaml")).toMatch(/type: Exact\n\s+value: \/healthz/);
  });

  it("keeps the long timeout on the socket's rule alone", () => {
    const route = template("httproute.yaml");
    expect(route.match(/timeouts:/g)).toHaveLength(1);
    expect(route.indexOf("timeouts:")).toBeLessThan(route.indexOf("/api/v1"));
    expect(route.indexOf("value: /ws")).toBeLessThan(route.indexOf("timeouts:"));
  });

  it("states a heartbeat that the server really has", () => {
    expect(CONFIG).toMatch(/int\("HEARTBEAT_SECONDS", 20, /);
    expect(values).toContain("the server pings every 20 s");
  });

  it("scales on a metric the server exports, and only ever one pod at a time down", () => {
    expect(read("apps/server/src/metrics.ts")).toContain('gauge("tetrizz_connections"');
    expect(template("keda-scaledobject.yaml")).toContain("tetrizz_connections");
    expect(values).toMatch(/scaleDownPods: 1$/m);
  });

  it("keeps the server's pod count out of the Deployment when an autoscaler owns it", () => {
    for (const f of ["server-deployment.yaml", "web-deployment.yaml"])
      expect(template(f)).toMatch(
        /\{\{- if not \.Values\.autoscaling\.(server|web)\.enabled \}\}\n\s+replicas:/,
      );
  });

  it("lets nothing out of the page pods and keeps the metadata address out of the notifier's reach", () => {
    expect(template("networkpolicy.yaml")).toContain("egress: []");
    expect(values).toContain("169.254.0.0/16");
  });
});

describe("the chart's CloudNativePG database agrees with the server and the other stacks", () => {
  const values = read("deploy/helm/tetrizz/values.yaml");
  const template = (f: string): string => read(`deploy/helm/tetrizz/templates/${f}`);
  const cluster = template("postgres-cluster.yaml");
  const image = /image: ghcr\.io\/cloudnative-pg\/postgresql:(\d+)\.(\d+)-system-trixie/.exec(
    values,
  );

  it("runs the PostgreSQL major that the Compose stack and CI run", () => {
    const compose = /image: postgres:(\d+)\./.exec(read("deploy/compose/compose.postgres.yaml"));
    const ci = /image: postgres:(\d+)\s/.exec(read(".github/workflows/ci.yml"));
    expect(image).not.toBeNull();
    expect(image![1]).toBe(compose![1]);
    expect(image![1]).toBe(ci![1]);
  });

  it("hands the server an address it accepts, from the Secret key the operator makes", () => {
    expect(template("_helpers.tpl")).toMatch(/cnpg\.enabled \}\}uri\{\{ else/);
    expect(CONFIG).toContain("postgres:// or postgresql://");
  });

  it("keeps every pod's connections, even at the most pods, below PostgreSQL's default limit", () => {
    const pool = Number(/poolMax: (\d+)/.exec(values)![1]);
    const most = Number(
      /maxReplicas: (\d+)/.exec(values.slice(values.indexOf("\nautoscaling:")))![1],
    );
    expect(pool * most).toBeLessThan(100);
  });

  it("makes no superuser, pins the image and names its pods the way the operator labels them", () => {
    expect(cluster).toContain("enableSuperuserAccess: false");
    expect(cluster).toContain('hasSuffix ":latest"');
    expect(cluster).toContain("cnpg.io/cluster:");
    expect(template("networkpolicy.yaml")).toContain('"cnpg.io/cluster"');
  });

  it("leaves the database owner's own Secret to the operator and offers no password value", () => {
    expect(cluster).not.toMatch(/password/i);
    expect(JSON.stringify(SCHEMA.properties.database.properties.cnpg.properties)).not.toMatch(
      /password/i,
    );
  });

  it("is refused together with an existing Secret, and with the database off", () => {
    expect(cluster).toContain("database.existingSecret");
    expect(cluster).toContain("needs database.driver postgres");
  });
});

describe("the chart's Valkey agrees with the server and the Compose stack", () => {
  const values = read("deploy/helm/tetrizz/values.yaml");
  const template = (f: string): string => read(`deploy/helm/tetrizz/templates/${f}`);
  const deployment = template("valkey-deployment.yaml");
  const compose = read("deploy/compose/compose.cluster.yaml");
  const valkeyProps = SCHEMA.properties.backplane.properties.valkey.properties;

  it("runs the Valkey release that the Compose stack runs", () => {
    const chart = /repository: docker\.io\/valkey\/valkey\n\s+# -- Tag[^\n]*\n\s+tag: (\S+)/.exec(
      values,
    );
    const stack = /image: valkey\/valkey:(\S+)/.exec(compose);
    expect(chart).not.toBeNull();
    expect(chart![1]).toBe(stack![1]);
  });

  it("writes nothing to disk and refuses a write when full, as the Compose stack does", () => {
    for (const line of ['save ""', "appendonly no", "maxmemory-policy noeviction"]) {
      expect(deployment).toContain(line);
      expect(compose).toContain(line);
    }
  });

  it("gives the store three quarters of the pod's memory, as the Compose stack does", () => {
    expect(template("_helpers.tpl")).toContain(
      "div (mul 3 (int .Values.backplane.valkey.memoryMb)) 4",
    );
    const memory = Number(/\n\s+memoryMb: (\d+)/.exec(values)![1]);
    const stack = /maxmemory (\d+)mb/.exec(compose);
    expect((memory * 3) / 4).toBe(Number(stack![1]));
  });

  it("builds an address the server accepts and keeps the password out of values and arguments", () => {
    expect(template("server-deployment.yaml")).toContain("redis://:$(VALKEY_PASSWORD)@%s:6379");
    expect(CONFIG).toContain('parsed.protocol === "redis:"');
    expect(Object.keys(valkeyProps).filter((k) => /password/i.test(k))).toEqual([]);
    expect(deployment).not.toContain("--requirepass");
    expect(deployment).toContain("exec valkey-server -");
    expect(deployment).toContain('include "tetrizz.secretEnv" (dict "name" "VALKEY_PASSWORD"');
    expect(template("_helpers.tpl")).toContain("secretKeyRef");
  });

  it("is one pod that is replaced and never rolled, with no budget that would block a drain", () => {
    expect(deployment).toContain("replicas: 1");
    expect(deployment).toContain("type: Recreate");
    expect(
      existsSync(join(__dirname, "..", "..", "deploy/helm/tetrizz/templates/valkey-pdb.yaml")),
    ).toBe(false);
  });

  it("is promised to come back empty without losing rooms only because the server puts them back", () => {
    const backplane = read("apps/server/src/backplane-redis.ts");
    expect(backplane).toContain("The store may have lost the directory while it was away");
    expect(backplane).toMatch(/void renew\(\);/);
    // The comment in values.yaml wraps over lines; compare it as one text.
    expect(values.replace(/\n\s*# /g, " ")).toContain("put the rooms they hold back by themselves");
  });

  it("is refused without its Secret, beside an address Secret and off the redis backplane", () => {
    expect(deployment).toContain("backplane.valkey.existingSecret is empty");
    expect(deployment).toContain(
      "backplane.valkey.enabled and backplane.existingSecret are both set",
    );
    expect(deployment).toContain("backplane.valkey.enabled needs backplane.type redis");
  });

  it("offers a key prefix the server accepts, no other", () => {
    const server = /!\/(\^[^/]+\$)\/\.test\(keyPrefix\)/.exec(CONFIG);
    expect(server).not.toBeNull();
    expect(SCHEMA.properties.backplane.properties.keyPrefix.pattern).toBe(server![1]);
  });
});
