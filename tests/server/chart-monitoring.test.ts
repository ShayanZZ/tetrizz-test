/**
 * The Helm chart carries copies of the Compose stack's alert rules and dashboards (a chart can only read
 * its own folder) and adds alerts of its own on metrics that other projects define. This test keeps the
 * copies current and the borrowed metric names on a list that was checked against those projects'
 * documentation, so a typo or a renamed metric cannot make an alert that never fires. Rendering,
 * schemas and the alerts' behaviour are checked by tests/harness/check_chart.py (helm, kubeconform, promtool).
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..", "..");
const CHART = join(ROOT, "deploy", "helm", "tetrizz");
const RULES = readFileSync(join(CHART, "files", "monitoring", "chart-rules.yml"), "utf8");
const TEMPLATE = readFileSync(join(CHART, "templates", "monitoring-prometheusrule.yaml"), "utf8");

/**
 * Metrics the chart's own alerts read from other projects, with where each is documented (read on 16 Dec 2026):
 * kube-state-metrics docs/metrics (pod, deployment, cronjob), the CloudNativePG monitoring page and its
 * default-monitoring.yaml (v1.31.0), the Barman Cloud plugin's observability page.
 */
const BORROWED = [
  "barman_cloud_cloudnative_pg_io_last_available_backup_timestamp",
  "barman_cloud_cloudnative_pg_io_last_failed_backup_timestamp",
  "cnpg_collector_pg_wal_archive_status",
  "cnpg_collector_up",
  "cnpg_pg_stat_archiver_failed_count",
  "kube_cronjob_created",
  "kube_cronjob_status_last_successful_time",
  "kube_deployment_status_replicas_unavailable",
  "kube_pod_container_status_last_terminated_reason",
  "kube_pod_container_status_restarts_total",
  "kube_pod_container_status_waiting_reason",
  "kube_pod_init_container_status_restarts_total",
];

describe("the chart's monitoring files", () => {
  it("has current copies of the rules and the dashboards it renders", () => {
    const r = spawnSync(
      process.execPath,
      [join(ROOT, "scripts", "sync-chart-monitoring.mjs"), "--check"],
      { encoding: "utf8" },
    );
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
  });

  it("reads no metric from another project that is not on the checked list", () => {
    const rules = RULES.split("\n")
      .filter((l) => !l.trimStart().startsWith("#"))
      .join("\n");
    const used = new Set(rules.match(/\b(?:kube|cnpg|barman_cloud)_[a-z_]+\b/g) ?? []);
    expect([...used].sort()).toEqual([...BORROWED].sort());
  });

  it("fills every placeholder of the rules from the template, and the template fills only what is used", () => {
    const used = new Set([...RULES.matchAll(/@([A-Z_]+)@/g)].map((m) => m[1]));
    const filled = new Set([...TEMPLATE.matchAll(/^\s+"([A-Z_]+)" /gm)].map((m) => m[1]));
    expect([...used].sort()).toEqual([...filled].sort());
  });

  it("names its own metrics only where the Compose rules are tested against the real server", () => {
    // the metrics of the room server are read from deploy/prometheus/rules/tetrizz.yml, which
    // deploy-monitoring.test.ts checks against /metrics; the chart's rules must not add any of its own
    expect(RULES).not.toMatch(/\btetrizz_[a-z_]+/);
  });
});
