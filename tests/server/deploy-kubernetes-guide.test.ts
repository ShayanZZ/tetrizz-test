/**
 * The Kubernetes guide (docs/KUBERNETES.md, Phase 8g-8c) says things about the chart, the server and the CI job that
 * a later change could make false without anyone noticing. This reads the guide and checks what can be read: every
 * file it names exists, every chart value it names is in the schema, the Secret keys and the numbers of the database
 * wait are the chart's and the server's, the Kubernetes versions are the ones the CI job runs, and the other
 * documents and the chart's own files point to it. No tool is needed, so it runs everywhere.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..", "..");
const read = (path: string): string => readFileSync(join(root, path), "utf8");
const CHART = "deploy/helm/tetrizz";

const guide = read("docs/KUBERNETES.md");
const values = read(`${CHART}/values.yaml`);
const schema = JSON.parse(read(`${CHART}/values.schema.json`)) as SchemaNode;
const spans = [...guide.matchAll(/`([^`\n]+)`/g)].map((m) => m[1]!);
const headings = [...guide.matchAll(/^#+ (.+)$/gm)].map((m) => m[1]!);

interface SchemaNode {
  properties?: Record<string, SchemaNode>;
}

/** Walks a dotted path through the schema; a node with no listed properties is free-form, so the rest is accepted. */
const inSchema = (path: string): boolean => {
  let node: SchemaNode = schema;
  for (const key of path.split(".")) {
    if (!node.properties) return true;
    const next = node.properties[key];
    if (!next) return false;
    node = next;
  }
  return true;
};

const filesBelow = (dir: string): string[] =>
  readdirSync(join(root, dir)).flatMap((name) => {
    const path = `${dir}/${name}`;
    return statSync(join(root, path)).isDirectory() ? filesBelow(path) : [path];
  });

describe("docs/KUBERNETES.md names real files", () => {
  const repoPaths = spans.filter((s) =>
    /^(?:\.github|apps|deploy|docs|packages|scripts|tests)\/[\w./-]+$/.test(s),
  );
  const chartPaths = spans.filter((s) => /^(?:ci|examples|files)\/[\w./-]+$/.test(s));

  it("finds the paths it is meant to check", () => {
    expect(repoPaths.length).toBeGreaterThan(10);
    expect(chartPaths.length).toBeGreaterThan(5);
  });

  it("only names files and folders of the repository that exist", () => {
    expect(repoPaths.filter((p) => !existsSync(join(root, p)))).toEqual([]);
  });

  it("only names files of the chart (ci/, examples/, files/) that exist", () => {
    expect(chartPaths.filter((p) => !existsSync(join(root, CHART, p)))).toEqual([]);
  });
});

describe("docs/KUBERNETES.md names real chart values", () => {
  const named = spans
    .map((s) => s.replace(/: .*$/, ""))
    .filter((s) =>
      /^(?:replicaCount|image|server|database|backplane|metrics|notifier|monitoring|ingress|gateway|networkPolicy|autoscaling|probes|podDisruptionBudget|topologySpread|antiAffinity|web)(?:\.[A-Za-z0-9_]+)+$|^(?:replicaCount|antiAffinity)$/.test(
        s,
      ),
    );

  it("finds the values it is meant to check", () => {
    expect(named.length).toBeGreaterThan(20);
  });

  it("only names values that the schema knows", () => {
    expect([...new Set(named)].filter((v) => !inSchema(v))).toEqual([]);
  });

  it("has a first values file whose keys are all in the schema", () => {
    const block = /A first `my-values.yaml`[\s\S]*?```yaml\n([\s\S]*?)```/.exec(guide)![1]!;
    const stack: { indent: number; key: string }[] = [];
    const paths: string[] = [];
    for (const line of block.split("\n")) {
      const m = /^(\s*)([A-Za-z][\w]*):/.exec(line);
      if (!m) continue;
      const indent = m[1]!.length;
      while (stack.length && stack[stack.length - 1]!.indent >= indent) stack.pop();
      stack.push({ indent, key: m[2]! });
      paths.push(stack.map((s) => s.key).join("."));
    }
    expect(paths).toContain("database.cnpg.enabled");
    expect(paths.filter((p) => !inSchema(p))).toEqual([]);
  });
});

describe("the Secrets of the guide are the chart's", () => {
  it("uses the default keys the values and the server deployment use", () => {
    const deployment = read(`${CHART}/templates/server-deployment.yaml`);
    for (const key of [
      "secretKey: DATABASE_URL",
      "secretKey: REDIS_URL",
      "secretKey: METRICS_TOKEN",
    ]) {
      expect(values).toContain(key);
    }
    expect(values).toMatch(/valkey:[\s\S]*?secretKey: password/);
    expect(values).toContain("accessKeyIdKey: ACCESS_KEY_ID");
    expect(values).toContain("secretAccessKeyKey: ACCESS_SECRET_KEY");
    for (const key of ["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID", "DISCORD_WEBHOOK_URL"]) {
      expect(deployment).toContain(key);
    }
    for (const key of [
      "DATABASE_URL",
      "REDIS_URL",
      "METRICS_TOKEN",
      "ACCESS_KEY_ID",
      "ACCESS_SECRET_KEY",
      "TELEGRAM_BOT_TOKEN",
      "TELEGRAM_CHAT_ID",
      "DISCORD_WEBHOOK_URL",
    ]) {
      expect(guide).toContain(`\`${key}\``);
    }
  });

  it("makes the Valkey Secret under the key the chart reads, in every example", () => {
    expect(guide).toContain("--from-literal=password=");
    expect(/kind: ExternalSecret[\s\S]*?- secretKey: password/.test(guide)).toBe(true);
    expect(guide).toContain("apiVersion: external-secrets.io/v1");
    expect(guide).toContain("bitnami.com/v1alpha1");
  });
});

describe("the database wait of the guide is the server's and the chart's", () => {
  it("states the server's default and range for DB_CONNECT_TIMEOUT_SECONDS", () => {
    const config = read("apps/server/src/config.ts");
    expect(config).toContain('int("DB_CONNECT_TIMEOUT_SECONDS", 120, 0, 600)');
    expect(guide).toMatch(/`DB_CONNECT_TIMEOUT_SECONDS` \(default 120, 0 to 600;/);
  });

  it("states the start-up window of the chart and the margin it must keep", () => {
    const startup = /startup:[\s\S]*?periodSeconds: (\d+)[\s\S]*?failureThreshold: (\d+)/.exec(
      values.slice(values.indexOf("\nprobes:")),
    )!;
    expect(Number(startup[1]) * Number(startup[2])).toBe(180);
    expect(guide).toContain("90 failed checks two\nseconds apart, 180 s");
    expect(guide).toContain("the\nwait plus 20 s");
    expect(read(`${CHART}/templates/_helpers.tpl`)).toMatch(/startSeconds[\s\S]*?\b20\b/);
  });
});

describe("the claims about the CI job", () => {
  it("names the Kubernetes versions that the matrix of the kubernetes job runs", () => {
    const ci = read(".github/workflows/ci.yml");
    const versions = [...ci.matchAll(/^\s+- kubernetes: "([\d.]+)"/gm)].map((m) => m[1]!);
    expect(versions).toHaveLength(2);
    for (const version of versions) expect(guide).toContain(version);
  });

  it("names no phase or part of the refactor as if it were still to come", () => {
    expect(guide).not.toMatch(
      /part 8g-8|next part of Phase 8g|Nothing here was run against Garage/,
    );
  });
});

describe("the guide is linked and cited", () => {
  it("is linked from the README, the deploy README and the static-host guide", () => {
    for (const file of ["README.md", "deploy/README.md", "docs/DEPLOYMENT.md"]) {
      expect(read(file)).toContain("`docs/KUBERNETES.md`");
    }
  });

  it("no longer holds the Kubernetes sections in docs/DEPLOYMENT.md", () => {
    expect(read("docs/DEPLOYMENT.md")).not.toMatch(
      /^#+ (?:Restoring PostgreSQL|Monitoring on Kubernetes|The lite mode)/m,
    );
  });

  it("is the document that the chart's own files name for those sections", () => {
    const chartFiles = filesBelow(CHART).filter(
      (f) => !f.endsWith("README.md") && !f.endsWith(".json"),
    );
    const citing = chartFiles.filter((f) => read(f).includes("docs/DEPLOYMENT.md"));
    // values.yaml names it once, for config.json brokers: that part really is in the static-host guide.
    expect(citing).toEqual([`${CHART}/values.yaml`]);
    expect([...read(`${CHART}/values.yaml`).matchAll(/docs\/DEPLOYMENT\.md/g)]).toHaveLength(1);
    expect(chartFiles.filter((f) => read(f).includes("docs/KUBERNETES.md")).length).toBeGreaterThan(
      5,
    );
  });

  it("has every section that a chart file quotes by name", () => {
    const quoted = filesBelow(CHART).flatMap((f) =>
      [...read(f).matchAll(/docs\/KUBERNETES\.md,?\s+"([^"]+)"/g)].map((m) => m[1]!),
    );
    expect(quoted.length).toBeGreaterThan(0);
    for (const title of quoted) expect(headings.some((h) => h.startsWith(title))).toBe(true);
  });
});
