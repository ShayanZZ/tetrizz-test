/**
 * The chart's PostgreSQL backup and restore (deploy/helm/tetrizz, Phase 8g-6c-2) against the custom
 * resources it writes: the field names and the allowed values are read from the vendored CRD schemas, so a
 * chart that offers a value the operator or the plugin would refuse fails here, without Helm or a cluster.
 * check_chart.py renders the chart and checks what comes out; this holds what needs no tool.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string): string => readFileSync(join(__dirname, "..", "..", path), "utf8");
const json = (path: string) => JSON.parse(read(path));
const SCHEMA = json("deploy/helm/tetrizz/values.schema.json");
const STORE = json("tests/fixtures/k8s-schemas/barmancloud.cnpg.io/objectstore_v1.json").properties
  .spec.properties;
const SCHEDULED = json("tests/fixtures/k8s-schemas/postgresql.cnpg.io/scheduledbackup_v1.json")
  .properties.spec.properties;
const CLUSTER = json("tests/fixtures/k8s-schemas/postgresql.cnpg.io/cluster_v1.json").properties
  .spec.properties;
const BACKUP = SCHEMA.properties.database.properties.cnpg.properties.backup.properties;
const RECOVERY = SCHEMA.properties.database.properties.cnpg.properties.recovery.properties;
const TEMPLATES = "deploy/helm/tetrizz/templates";
const store = read(`${TEMPLATES}/postgres-objectstore.yaml`);
const scheduled = read(`${TEMPLATES}/postgres-scheduledbackup.yaml`);
const cluster = read(`${TEMPLATES}/postgres-cluster.yaml`);
const values = read("deploy/helm/tetrizz/values.yaml");
const matches = (pattern: string, text: string): boolean => new RegExp(pattern).test(text);

describe("the chart's PostgreSQL backup offers what the plugin and the operator accept", () => {
  it("keeps the plugin's own retention rule: a number and d, w or m", () => {
    expect(BACKUP.retentionPolicy.pattern).toBe(STORE.retentionPolicy.pattern);
    expect(matches(BACKUP.retentionPolicy.pattern, "30d")).toBe(true);
    expect(matches(BACKUP.retentionPolicy.pattern, "4w")).toBe(true);
    expect(matches(BACKUP.retentionPolicy.pattern, "30days")).toBe(false);
    expect(matches(BACKUP.retentionPolicy.pattern, "")).toBe(false);
  });

  it("offers the compression and addressing styles the ObjectStore lists, and none for data it lacks", () => {
    const conf = STORE.configuration.properties;
    const listed = (e: { enum: string[] }): string[] => e.enum.filter((x) => x !== "");
    expect(listed(BACKUP.compression.properties.wal).sort()).toEqual(
      [...conf.wal.properties.compression.enum].sort(),
    );
    expect(listed(BACKUP.compression.properties.data).sort()).toEqual(
      [...conf.data.properties.compression.enum].sort(),
    );
    expect(listed(BACKUP.addressingStyle).sort()).toEqual([...conf.s3AddressingStyle.enum].sort());
  });

  it("offers the backup targets the ScheduledBackup lists", () => {
    expect([...BACKUP.target.enum].sort()).toEqual([...SCHEDULED.target.enum].sort());
  });

  it("writes only fields the ObjectStore and the ScheduledBackup have", () => {
    for (const field of ["retentionPolicy", "configuration", "instanceSidecarConfiguration"]) {
      expect(STORE).toHaveProperty(field);
      expect(store).toContain(`${field}:`);
    }
    const conf = STORE.configuration.properties;
    for (const field of [
      "destinationPath",
      "endpointURL",
      "s3AddressingStyle",
      "endpointCA",
      "s3Credentials",
      "wal",
      "data",
    ]) {
      expect(conf).toHaveProperty(field);
      expect(store).toContain(`${field}:`);
    }
    expect(Object.keys(conf.s3Credentials.properties)).toEqual(
      expect.arrayContaining(["accessKeyId", "secretAccessKey", "region", "inheritFromIAMRole"]),
    );
    expect(Object.keys(STORE.instanceSidecarConfiguration.properties)).toEqual(
      expect.arrayContaining(["env", "resources"]),
    );
    for (const field of [
      "schedule",
      "immediate",
      "backupOwnerReference",
      "method",
      "target",
      "cluster",
      "pluginConfiguration",
    ]) {
      expect(SCHEDULED).toHaveProperty(field);
      expect(scheduled).toContain(`${field}:`);
    }
    expect(SCHEDULED.method.enum).toContain("plugin");
    expect(SCHEDULED.backupOwnerReference.enum).toContain("self");
  });

  it("leaves the ObjectStore's serverName empty and names the folder in the Cluster's plugin parameters", () => {
    expect(store).not.toMatch(/^\s+serverName:/m);
    expect(cluster).toContain("serverName: {{ . | quote }}");
    expect(Object.keys(CLUSTER.plugins.items.properties)).toEqual(
      expect.arrayContaining(["name", "isWALArchiver", "parameters"]),
    );
  });

  it("uses the plugin, not the built-in Barman Cloud support that 1.32 removes", () => {
    for (const text of [store, scheduled, cluster, read(`${TEMPLATES}/_helpers.tpl`)]) {
      expect(text).not.toContain("barmanObjectStore");
    }
    expect(read(`${TEMPLATES}/_helpers.tpl`)).toContain("barman-cloud.cloudnative-pg.io");
    expect(scheduled).toContain("method: plugin");
  });

  it("asks for the six-field cron of the operator, seconds first", () => {
    expect(matches(BACKUP.schedule.pattern, "0 17 3 * * *")).toBe(true);
    expect(matches(BACKUP.schedule.pattern, "17 3 * * *")).toBe(false);
    expect(values).toMatch(/schedule: "0 17 3 \* \* \*"/);
  });

  it("is off by default and archives a first backup at once when it is on", () => {
    const block = values.slice(values.indexOf("\n    backup:\n      # -- Archive WAL"));
    expect(block).toMatch(/\n {6}enabled: false/);
    expect(block).toMatch(/\n {6}immediate: true/);
    expect(block).toMatch(/\n {6}target: prefer-standby/);
  });

  it("keeps secrets out of the values: keys are read from a Secret, never written", () => {
    expect(JSON.stringify(BACKUP)).not.toMatch(/"(accessKey|secretKey|password|token)"/i);
    expect(store).toContain("existingSecret");
    expect(store).not.toMatch(/accessKeyId:\s*\{\{\s*\$b\.credentials\.accessKeyIdKey/);
  });
});

describe("the chart's restore reads the copies without meeting its own archive", () => {
  it("accepts the time forms the operator documents and requires a time zone", () => {
    const pattern = RECOVERY.targetTime.pattern as string;
    expect(matches(pattern, "2026-12-10 10:00:00+00")).toBe(true);
    expect(matches(pattern, "2026-12-10 10:00:00.00000+02")).toBe(true);
    expect(matches(pattern, "2026-12-10T10:00:00Z")).toBe(true);
    expect(matches(pattern, "2026-12-10 10:00:00")).toBe(false);
    expect(matches(RECOVERY.backupID.pattern, "20261210T031700")).toBe(true);
    expect(matches(RECOVERY.backupID.pattern, "yesterday")).toBe(false);
  });

  it("bootstraps by recovery from one external cluster read through the plugin", () => {
    const recovery = CLUSTER.bootstrap.properties.recovery.properties;
    expect(Object.keys(recovery)).toEqual(
      expect.arrayContaining(["source", "database", "owner", "recoveryTarget"]),
    );
    expect(Object.keys(recovery.recoveryTarget.properties)).toEqual(
      expect.arrayContaining(["targetTime", "backupID"]),
    );
    expect(Object.keys(CLUSTER.externalClusters.items.properties)).toContain("plugin");
    expect(cluster).toContain("source: origin");
  });

  it("refuses to archive into the folder it reads, with the operator's own words", () => {
    expect(cluster).toContain("Expected empty archive");
    expect(cluster).toContain('eq (include "tetrizz.postgres.recoverySource" .)');
  });

  it("has the guide and the example say the same two things about the two folders", () => {
    const example = read("deploy/helm/tetrizz/examples/cnpg-restore-values.yaml");
    const read1 = /recovery:\n(?:.*\n)*? {6}serverName: (\S+)/.exec(example)![1];
    const write1 = /backup:\n(?:.*\n)*? {6}serverName: (\S+)/.exec(example)![1];
    expect(read1).not.toBe(write1);
    expect(example).toContain("Restoring PostgreSQL");
    expect(read("docs/KUBERNETES.md")).toMatch(/^#+ Restoring PostgreSQL/m);
  });

  it("renders every values file of ci/ that a test below the chart depends on", () => {
    const ci = readdirSync(join(__dirname, "..", "..", "deploy/helm/tetrizz/ci"));
    expect(ci).toEqual(
      expect.arrayContaining(["cnpg-backup-values.yaml", "cnpg-backup-iam-values.yaml"]),
    );
  });
});
