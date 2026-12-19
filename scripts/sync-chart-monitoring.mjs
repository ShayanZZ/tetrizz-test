#!/usr/bin/env node
// A Helm chart can only read files inside its own folder, so the alert rules and the Grafana
// dashboards of the Compose stack (deploy/prometheus, deploy/grafana) are copied into the chart,
// byte for byte, and the chart changes only what must differ on Kubernetes (the job label) when it
// renders them. One source, one copy: run this after changing a source file.
//
//   node scripts/sync-chart-monitoring.mjs           copy the sources into the chart
//   node scripts/sync-chart-monitoring.mjs --check   exit 1 when a copy is missing or different (CI, tests)
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const chart = join(root, "deploy", "helm", "tetrizz", "files", "monitoring");

/** [source file or folder, copy] pairs, relative to the repository root and to the chart's files/monitoring. */
export const COPIES = [
  ["deploy/prometheus/rules/tetrizz.yml", "tetrizz-rules.yml"],
  ["deploy/grafana/dashboards", "dashboards"],
  ["deploy/grafana/analytics/dashboards", "dashboards-analytics"],
];

/** Every (source path, copy path) pair, with folders expanded to their files. */
export function pairs() {
  const out = [];
  for (const [from, to] of COPIES) {
    const src = join(root, from);
    if (readdirSyncOrNull(src)) {
      for (const f of readdirSync(src)
        .filter((n) => n.endsWith(".json"))
        .sort())
        out.push([join(src, f), join(chart, to, f)]);
    } else {
      out.push([src, join(chart, to)]);
    }
  }
  return out;
}

function readdirSyncOrNull(p) {
  try {
    return readdirSync(p);
  } catch {
    return null;
  }
}

/** Problems found by comparing the copies with the sources; also lists copies whose source is gone. */
export function problems() {
  const found = [];
  for (const [src, dst] of pairs()) {
    if (!existsSync(dst)) found.push(`missing: ${dst.slice(root.length + 1)}`);
    else if (!readFileSync(src).equals(readFileSync(dst)))
      found.push(`differs from ${src.slice(root.length + 1)}: ${dst.slice(root.length + 1)}`);
  }
  for (const [, to] of COPIES) {
    const dir = join(chart, to);
    const names = readdirSyncOrNull(dir);
    if (!names || !to.startsWith("dashboards")) continue;
    const wanted = new Set(pairs().map(([, d]) => d));
    for (const n of names)
      if (!wanted.has(join(dir, n)))
        found.push(`no source for: ${join(dir, n).slice(root.length + 1)}`);
  }
  return found;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--check")) {
    const found = problems();
    for (const p of found) console.error(p);
    if (found.length) {
      console.error("run: node scripts/sync-chart-monitoring.mjs");
      process.exit(1);
    }
    console.log("chart copies of the rules and dashboards are current");
  } else {
    for (const [src, dst] of pairs()) {
      mkdirSync(dirname(dst), { recursive: true });
      copyFileSync(src, dst);
    }
    console.log(`copied ${pairs().length} files into deploy/helm/tetrizz/files/monitoring`);
  }
}
