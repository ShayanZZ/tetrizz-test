/**
 * The kind job (tests/kind, the `kubernetes` job of ci.yml, Phase 8g-8b). No cluster and no Docker here, so
 * this holds what can be read: the files of the job agree with each other, with the chart and with the
 * guide, and every download the job makes is pinned. Whether the job passes is known only from CI.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string): string => readFileSync(join(__dirname, "..", "..", path), "utf8");
const run = read("tests/kind/run.sh");
const versions = read("tests/kind/versions.env");
const kindConfig = read("tests/kind/kind-config.yaml");
const garage = read("tests/kind/garage.yaml");
const values = read("tests/kind/values.yaml");
const restore = read("tests/kind/values-restore.yaml");
const probe = read("tests/kind/rollout-probe.mjs");
const ci = read(".github/workflows/ci.yml");
const chart = read("deploy/helm/tetrizz/Chart.yaml");
const guide = read("docs/KUBERNETES.md");
const garageCompose = read("deploy/garage/compose.yaml");

const pin = (name: string): string => new RegExp(`^${name}=(\\S+)$`, "m").exec(versions)![1]!;

describe("tests/kind/versions.env", () => {
  it("pins every download by a SHA-256 and says which version it is", () => {
    for (const name of ["KIND", "CERT_MANAGER", "CNPG", "BARMAN_PLUGIN"]) {
      expect(pin(`${name}_VERSION`)).toMatch(/^\d+\.\d+\.\d+$/);
      expect(pin(`${name}_SHA256`)).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(pin("TRAEFIK_CHART_VERSION")).toMatch(/^\d+\.\d+\.\d+$/);
    expect(pin("GARAGE_IMAGE")).toMatch(/^dxflrs\/garage:v2\.\d+\.\d+$/);
  });

  it("uses the Garage image and the plugin version that the compose stack and the guide name", () => {
    expect(garageCompose).toContain(`image: ${pin("GARAGE_IMAGE")}`);
    expect(guide).toContain(
      `plugin-barman-cloud/releases/download/v${pin("BARMAN_PLUGIN_VERSION")}/manifest.yaml`,
    );
  });

  it("is what run.sh downloads, checks and uses", () => {
    for (const name of ["CERT_MANAGER", "CNPG", "BARMAN_PLUGIN"]) {
      expect(run).toContain(`$${name}_SHA256`);
      expect(run).toContain(`$${name}_VERSION`);
    }
    expect(run).toContain('--version "$TRAEFIK_CHART_VERSION"');
    expect(run).toContain("fetch_pinned");
    // Nothing is applied from the network without the checksum.
    expect(run).not.toMatch(/kubectl apply[^\n]*-f https?:/);
    expect(ci).toContain("${KIND_SHA256}");
  });
});

describe("the cluster and the object store", () => {
  it("reaches the ingress controller's NodePort from port 8080 of the machine, over four nodes", () => {
    expect(kindConfig).toMatch(/containerPort: 30080/);
    expect(kindConfig).toMatch(/hostPort: 8080/);
    expect(run).toContain("ports.web.nodePort=30080");
    expect(run).toContain("SITE=http://$HOST:8080");
    expect(kindConfig.match(/role: worker/g)).toHaveLength(3);
    expect(kindConfig.match(/role: control-plane/g)).toHaveLength(1);
  });

  it("runs Garage as deploy/garage does, and the chart's endpoint is its Service", () => {
    expect(garage).toContain('command: ["/garage", "server", "--single-node", "--default-bucket"]');
    expect(garage).toContain("image: ${GARAGE_IMAGE}");
    expect(run).toContain("deploy/garage/garage.toml");
    const port = /containerPort: (\d+)/.exec(garage)![1];
    expect(garage).toMatch(new RegExp(`port: ${port}$`, "m"));
    expect(values).toContain(`endpointURL: http://garage.garage.svc.cluster.local:${port}`);
    expect(values).toContain("addressingStyle: path");
    expect(values).toContain("checksumWhenRequired: true");
  });

  it("puts no key in a file: the job makes them", () => {
    expect(garage).not.toMatch(/GARAGE_(DEFAULT_)?(ACCESS|SECRET)_KEY|RPC_SECRET/);
    expect(run).toMatch(/ACCESS_KEY="GK\$\(openssl rand -hex 16\)"/);
    expect(run).toMatch(/SECRET_KEY=\$\(openssl rand -hex 32\)/);
  });
});

describe("the values", () => {
  it("name the Secrets and the host that run.sh makes and asks for", () => {
    for (const secret of ["tetrizz-backup-s3", "tetrizz-valkey-auth"]) {
      expect(values).toContain(secret);
      expect(run).toContain(`secret generic ${secret}`);
    }
    expect(values).toContain("- tetrizz.kind.test");
    expect(values).toContain("http://tetrizz.kind.test:8080");
    expect(run).toContain("HOST=tetrizz.kind.test");
  });

  it("use the images that run.sh builds and loads", () => {
    expect(values).toContain("repository: tetrizz-server");
    expect(values).toContain("repository: tetrizz-web");
    expect(run).toContain("tetrizz-$target:$TAG_A");
    expect(run).toContain("kind load docker-image");
    expect(ci).toContain("tags: tetrizz-server:kind1");
    expect(ci).toContain("tags: tetrizz-web:kind1");
    expect(run).toContain("TAG_A=kind1");
  });

  it("keep the owner's pod on the same signal as the Compose stack's check", () => {
    expect(values).toMatch(/^metrics:\n {2}enabled: true$/m);
    expect(run).toContain("tetrizz_backplane_rooms_held");
    // The room of a step is the only one held, or the pod that holds it cannot be told from one that holds two.
    expect(run).toMatch(
      /step "the pod that holds the room is killed"\nwait_no_rooms\nprobe_start KILL/,
    );
    expect(read("tests/harness/check_stack.sh")).toContain("tetrizz_backplane_rooms_held 1");
  });

  it("asserts that a fresh install restarts no server container, right after the database is Ready", () => {
    expect(run).toMatch(
      /--for=condition=Ready --timeout=300s\n\nstep "the server pods started without a restart"\n/,
    );
    expect(run).toContain('containerStatuses[?(@.name=="server")].restartCount');
    expect(run).toMatch(/\(\(total == 0\)\) \|\| fail/);
    // The wait that makes this true is in the chart's defaults (the kind values do not shorten it).
    expect(values).not.toContain("DB_CONNECT_TIMEOUT_SECONDS");
    expect(values).not.toMatch(/startup:/);
  });

  it("restore from the first installation into folders that differ", () => {
    expect(restore).toMatch(/serverName: restored/);
    expect(restore).toMatch(/recovery:\n {6}enabled: true/);
    expect(run).toContain('--set "database.cnpg.recovery.serverName=$RELEASE-postgres"');
    expect(run).toContain("select v from kind_marker");
  });
});

describe("the job in ci.yml", () => {
  const job = ci.slice(ci.indexOf("  kubernetes:\n"), ci.indexOf("  ci-result:"));

  it("is in the CI result", () => {
    expect(job.length).toBeGreaterThan(500);
    const needs = ci.slice(
      ci.indexOf("  ci-result:"),
      ci.indexOf("    runs-on", ci.indexOf("  ci-result:")),
    );
    expect(needs).toContain("      - kubernetes\n");
  });

  it("runs the script on the oldest Kubernetes the chart names and on a newer one, by digest", () => {
    const minimum = /kubeVersion: ">=(\d+\.\d+)\./.exec(chart)![1]!;
    const matrix = [...job.matchAll(/- kubernetes: "(\d+\.\d+\.\d+)"\n\s+node-image: (\S+)/g)];
    expect(matrix.length).toBe(2);
    expect(matrix[0]![1]).toMatch(new RegExp(`^${minimum.replace(".", "\\.")}\\.`));
    for (const [, version, image] of matrix) {
      expect(image).toMatch(
        new RegExp(`^kindest/node:v${version!.replace(/\./g, "\\.")}@sha256:[0-9a-f]{64}$`),
      );
    }
    expect(job).toContain("run: bash tests/kind/run.sh");
    expect(job).toContain("fail-fast: false");
  });

  it("verifies kubectl and kind against a checksum", () => {
    expect(job).toContain("sha256sum -c -");
    expect(job.match(/sha256sum -c -/g)!.length).toBe(2);
  });

  it("uses Helm 4, as the chart job does", () => {
    expect(job).toContain("version: v4.3.3");
  });
});

describe("what the job asserts", () => {
  it("covers the steps the plan names", () => {
    for (const step of [
      "install the chart",
      "rolling update to",
      "rollback to",
      "the pod that holds the room is killed",
      "a backup reaches the object store",
      "a second installation is made from the backup",
    ]) {
      expect(run).toContain(step);
    }
    expect(run).toContain("helm rollback");
    expect(run).toContain("helm test");
    expect(run).toContain("--grace-period=0 --force");
    expect(run).toContain("no other pod took over the room");
    expect(run).toContain("pod-security.kubernetes.io/enforce=restricted");
  });

  it("fails an update during which a request failed, or in which the player was never dropped", () => {
    expect(run).toContain("requests failed during the change");
    expect(run).toContain("so the test did not exercise what it should");
    expect(run).toContain("((reconnects >= $1))");
    expect(run).toMatch(/probe_stop 1\n/);
  });

  it("prints the state of the cluster when it fails, and always deletes it unless asked", () => {
    expect(run).toContain("if ((status != 0)); then diagnose; fi");
    expect(run).toContain("KEEP_CLUSTER");
    expect(run).toContain("trap cleanup EXIT");
  });
});

describe("tests/kind/rollout-probe.mjs", () => {
  it("speaks the protocol of the server's own client check", () => {
    const stack = read("tests/harness/check_cluster.mjs");
    for (const frame of ['t: "hello"', 't: "create"', 't: "join"', 't: "ev"', 't: "list"']) {
      expect(probe).toContain(frame);
      expect(stack).toContain(frame);
    }
    expect(probe).toContain("tetrizz-player-id-v1:");
    expect(probe).toContain("SIGTERM");
    expect(probe).toMatch(/DONE reconnects=/);
    // run.sh reads exactly that line.
    expect(run).toContain("DONE reconnects=");
  });
});
