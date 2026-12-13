/**
 * The files of the several-server stack (deploy/compose/compose.cluster.yaml and its monitoring) have to agree
 * with each other and with the server. check_deploy.py has Compose and promtool read them, and
 * check_stack.sh runs them; this holds what neither of those would notice.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../../apps/server/src/config";

const read = (path: string): string => readFileSync(join(__dirname, "..", "..", path), "utf8");
const CLUSTER = read("deploy/compose/compose.cluster.yaml");
const ONE = read("deploy/prometheus/prometheus.yml");
const MANY = read("deploy/prometheus/prometheus.cluster.yml");

/** The value of a `NAME: value` line of a compose file. */
const setting = (file: string, name: string): string => {
  const value = new RegExp(`^\\s+${name}: (.+)$`, "m").exec(file)?.[1];
  expect(value, `${name} is not set`).toBeDefined();
  return value!.replace(/^"(.*)"$/, "$1");
};

/** A Prometheus file without its comments, and without the job that asks the room servers. */
const rest = (file: string): string[] =>
  file
    .replace(/^ {2}- job_name: tetrizz\n(?: {4}.*\n)+/m, "")
    .split("\n")
    .filter((line) => line.trim() && !line.trim().startsWith("#"));

describe("the several-server stack", () => {
  it("gives the server settings it accepts, with the shared database and store", () => {
    const postgres = read("deploy/compose/compose.postgres.yaml");
    const fill = (value: string) => value.replace(/\$\{\w+\}/g, "abc123");
    const { config, problems } = loadConfig({
      DB_DRIVER: setting(postgres, "DB_DRIVER"),
      DATABASE_URL: fill(setting(postgres, "DATABASE_URL")),
      BACKPLANE: setting(CLUSTER, "BACKPLANE"),
      REDIS_URL: fill(setting(CLUSTER, "REDIS_URL")),
    });
    expect(problems).toEqual([]);
    expect(config.database.driver).toBe("postgres");
    expect(config.backplane).toMatchObject({ kind: "redis", url: "redis://:abc123@valkey:6379" });
    // POD_ID must stay unset: every container, and every start of it, needs its own id.
    expect(CLUSTER).not.toMatch(/^\s+POD_ID:/m);
  });

  it("runs the Valkey release that CI tests against", () => {
    const tested = /VALKEY_VERSION: "([\d.]+)"/.exec(read(".github/workflows/ci.yml"))?.[1];
    const run = /image: valkey\/valkey:([\d.]+)-alpine/.exec(CLUSTER)?.[1];
    expect(run).toBeDefined();
    expect(run).toBe(tested);
  });

  it("has the same Prometheus settings as one server, apart from asking each server", () => {
    const added = "  - /etc/prometheus/rules-cluster/*.yml";
    expect(rest(MANY).filter((line) => line !== added)).toEqual(rest(ONE));
    expect(rest(MANY)).toContain(added);
    expect(MANY).toMatch(/job_name: tetrizz\n(?: {4}.*\n)*? {4}dns_sd_configs:/);
    expect(MANY).toContain('- names: ["server"]');
  });

  it("alerts when fewer servers answer than the stack runs", () => {
    const replicas = /replicas: (\d+)/.exec(CLUSTER)?.[1];
    const rules = read("deploy/prometheus/rules-cluster/tetrizz-cluster.yml");
    expect(rules).toContain(`count(up{job="tetrizz"} == 1) < ${replicas}\n`);
  });

  it("mounts the file it says it mounts", () => {
    const mounts = [
      ...read("deploy/compose/compose.cluster.monitoring.yaml").matchAll(/- \.\/(\S+?):\/\S+/g),
    ];
    expect(mounts.length).toBe(1);
    for (const [, path] of mounts)
      expect(existsSync(join(__dirname, "..", "..", path!))).toBe(true);
  });
});
