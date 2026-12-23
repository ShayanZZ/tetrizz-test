# Progress log: Phase 8g-8c

Moved word for word from `docs/PROGRESS.md` on 21 Dec 2026.

## Phase 8g-8c - the Kubernetes guide (done)

20 Dec 2026, from `TetriZZ_phase8g8b_fixes3.zip` (the owner said it ran green like the fixes2 one, sent the logs, and said "continue"). No Docker and no cluster in the sandbox; nothing the chart renders changed.

### What changed

- **`docs/KUBERNETES.md`** (new, about 40 KB). In order: what the kind job proves and what it does not (written from the logs of the green run); what a cluster needs; three shapes (lite, small, production) and the values file to start from; the install from a checkout, and after the first tag from the OCI chart with the `cosign verify` command of the release summary; the Secrets table (every key and when it is needed), making them by hand, with External Secrets (`external-secrets.io/v1`) and with Sealed Secrets (`bitnami.com/v1alpha1`; same name and namespace; back up the controller's key); the wait for the database (`DB_CONNECT_TIMEOUT_SECONDS` 120 s, the start-up window 180 s, the 20 s margin the chart refuses to go under, how to read a pod that is Running but not Ready or that restarted); what players see during an update; the moved sections (lite mode, PostgreSQL backup, restore, monitoring); Kustomize and GitOps; a table of faults.
- **The moved text was corrected, not just moved.** "Nothing was run against Garage" is now what the kind job did (backup to a single-node Garage and restore, both Kubernetes versions) and what it did not (a Garage on its own machine behind a certificate); the restore paragraph now says what is still untried (a restore to a time, a chosen base backup, what an upgrade does when `recovery` is dropped); the lite mode and the monitoring objects are still said **not to have run on a cluster**; the sidecar's resources are "measured only on the kind job's nearly empty database".
- **`docs/DEPLOYMENT.md`** keeps the static hosts and has a table row and a short pointer for Kubernetes. **Links** in the README (two places), `deploy/README.md`, and the chart's comments and files that named `docs/DEPLOYMENT.md` for Kubernetes content (`values.yaml` twice, `NOTES.txt`, three examples, `sqlite-restore.sh`, `chart-rules.yml`, `deploy/garage/compose.yaml`). The chart README needed no change (helm-docs 1.16.1 makes the same file). Three tests that read the guide (`cnpg-backup`, `deploy-garage`, `deploy-kind`) read the new file.
- **`tests/server/deploy-kubernetes-guide.test.ts`** (16 tests): every repository path and chart file the guide names exists; every chart value it names (and every key of its first values file) is in the schema; the Secret keys are the chart's; the wait's default and range are the server's and the window and margin are the chart's; the Kubernetes versions are the CI matrix's (two exactly); no phase talk left in the guide; the README, `deploy/README.md` and `docs/DEPLOYMENT.md` link to it; no chart file except one still names `docs/DEPLOYMENT.md`; every section a chart file quotes exists.
- `CHANGELOG.md` and `docs/PLAN.md` (row 8g-8c).

### Decisions (mine; the owner can overrule)

- **One guide per target**, like `docs/DOCKER.md`: `docs/DEPLOYMENT.md` was 39 KB of static hosts and Kubernetes together; it is 17 KB now.
- **External Secrets and Sealed Secrets are in the guide as text, not as example files in the chart**, with no version of either tool pinned (the guide says to look up the release you install). The API versions were read on the projects' own pages on 20 Dec 2026. Nothing here ran against a cluster with either tool.
- **The install is "from a checkout" until a tag exists**, and the guide says so; the OCI commands are the release summary's, not yet seen from a real release.
- **No section on uninstalling**: what `helm uninstall` leaves behind (the SQLite claims are kept on purpose) is said where it matters; the rest was not tested.

### Checked here

- Tools as pinned in `ci.yml` (checksums verified): helm-docs 1.16.1, kustomize 5.8.3, kubeconform 0.8.0, kube-linter 0.8.3, promtool 3.17.0, and Helm 4.3.3 from conda-forge. `check_chart.py --require` passes (it includes "README.md is what helm-docs makes of values.yaml"); Prettier on the whole repository; the new test and the three it touched; the whole suite, ESLint and typecheck (see the end of this section for the numbers).
- **Two of the first twelve breaks of the new test were missed** (a README link removed while a second mention stayed; a Kubernetes version changed in the node image's tag but not in the matrix, so the old number was still in the file): the checks now look for the exact link and read the matrix. After that all twelve and three more were caught; every file was restored from a backup.

### Not done, not tried

- The guide was not run: its commands (`kubectl label`, `helm install`, `kubeseal`, the `ExternalSecret`) are the tools' documented forms and the chart's names, checked against the chart, not typed into a cluster. The `ExternalSecret` was not validated against the operator's schema.
- The Prometheus Operator part of the kind job, the GitOps examples from the OCI chart, and the lite mode on a cluster are as before.
- I did not read the Helm 3 compatibility of the chart: the guide says Helm 4.3.3 is what is tried.
