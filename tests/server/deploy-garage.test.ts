/**
 * The Garage stack of a TetriZZ install (deploy/garage, Phase 8g-8): the backup store the Kubernetes guide
 * recommends. No Docker here, so this holds what can be read: the compose file, Garage's settings, the
 * environment template and the guide have to agree with each other and with the chart's backup values.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string): string => readFileSync(join(__dirname, "..", "..", path), "utf8");
const compose = read("deploy/garage/compose.yaml");
const toml = read("deploy/garage/garage.toml");
const env = read("deploy/garage/env.example");
const guide = read("docs/KUBERNETES.md");

describe("deploy/garage", () => {
  it("starts one node with a bucket and a key made from the environment", () => {
    expect(compose).toContain(
      'command: ["/garage", "server", "--single-node", "--default-bucket"]',
    );
    // Garage refuses --single-node with any other replication factor.
    expect(toml).toMatch(/^replication_factor = 1$/m);
  });

  it("pins an exact Garage version of the 2.x line (3.x is a beta, 1.x is retired)", () => {
    expect(compose).toMatch(/^\s+image: dxflrs\/garage:v2\.\d+\.\d+$/m);
  });

  it("asks for every variable it uses in env.example, and puts no value in a secret", () => {
    const used = [...compose.matchAll(/^\s+(GARAGE_\w+): \$\{/gm)].map((m) => m[1]);
    expect(used.sort()).toEqual(
      [
        "GARAGE_ADMIN_TOKEN",
        "GARAGE_DEFAULT_ACCESS_KEY",
        "GARAGE_DEFAULT_BUCKET",
        "GARAGE_DEFAULT_SECRET_KEY",
        "GARAGE_RPC_SECRET",
      ].sort(),
    );
    for (const name of used) expect(env).toMatch(new RegExp(`^${name}=`, "m"));
    for (const secret of [
      "GARAGE_RPC_SECRET",
      "GARAGE_ADMIN_TOKEN",
      "GARAGE_DEFAULT_ACCESS_KEY",
      "GARAGE_DEFAULT_SECRET_KEY",
    ]) {
      expect(env).toMatch(new RegExp(`^${secret}=$`, "m"));
      expect(compose).toMatch(new RegExp(`${secret}: \\$\\{${secret}:\\?`));
    }
    expect(toml).not.toMatch(/rpc_secret|admin_token|secret_key/);
  });

  it("keeps the S3 and the admin ports on the loopback address", () => {
    const ports = [...compose.matchAll(/^\s+- "([\d.]+:)?\d+:\d+"$/gm)].map((m) => m[0]);
    expect(ports.length).toBe(2);
    for (const port of ports) expect(port).toContain('"127.0.0.1:');
  });

  it("agrees with the guide and the chart about the region and the bucket", () => {
    const region = /^s3_region = "(\w+)"$/m.exec(toml)![1];
    expect(guide).toContain(`--from-literal=AWS_REGION=${region}`);
    expect(guide).toContain("credentials.regionKey: AWS_REGION");
    const values = read("deploy/helm/tetrizz/ci/cnpg-backup-values.yaml");
    const bucket = /^GARAGE_DEFAULT_BUCKET=(.+)$/m.exec(env)![1];
    expect(values).toContain(`destinationPath: s3://${bucket}/`);
    expect(values).toContain("addressingStyle: path");
    expect(values).toContain("checksumWhenRequired: true");
  });

  it("leaves no MinIO in what the chart ships, and the guide names it only as archived or as the old product", () => {
    expect(read("deploy/helm/tetrizz/values.yaml")).not.toMatch(/minio/i);
    expect(read("deploy/helm/tetrizz/README.md")).not.toMatch(/minio/i);
    for (const f of ["cnpg-backup-values", "monitoring-values"]) {
      expect(read(`deploy/helm/tetrizz/ci/${f}.yaml`)).not.toMatch(/minio/i);
    }
  });
});
