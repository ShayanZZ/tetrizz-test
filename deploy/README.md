# deploy/

Everything that runs or ships TetriZZ, apart from the two entry points that stay at the top of the repository
(`Dockerfile` and `compose.yaml`, which `docker build .` and `docker compose up` find without options).

| Folder or file                                                | What it is                                                                                        |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `compose/`                                                    | The Docker Compose add-on files (PostgreSQL, monitoring, analytics, cluster) and `env.example`.   |
| `Caddyfile`                                                   | The front door of the VPS stack: TLS, the page, `/ws`, `/api/v1`.                                 |
| `web/`                                                        | Caddyfile and `config.json` of the page-only image (`--target web`).                              |
| `helm/tetrizz/`                                               | The Kubernetes chart: room server, page, Ingress or Gateway route, network policies, autoscaling. |
| `kustomize/`                                                  | The chart rendered into a Kustomize base, with overlays for dev, staging and production.          |
| `gitops/`                                                     | Argo CD and Flux examples that read the overlays or the chart.                                    |
| `garage/`                                                     | Garage (an S3-compatible store) for the PostgreSQL backups, run on its own machine.               |
| `prometheus/`, `alertmanager/`, `loki/`, `alloy/`, `grafana/` | The monitoring stack's configuration, rules and dashboards.                                       |
| `postgres/`                                                   | The script that makes the read-only role of the business dashboards.                              |
| `cloudflare/`                                                 | The `_headers` file for Cloudflare Pages.                                                         |

The guides: `docs/DOCKER.md` (the VPS stack), `docs/KUBERNETES.md` (the Helm chart, Kustomize and GitOps), `docs/DEPLOYMENT.md` (the static hosts), `docs/SERVER.md` (the server's settings).

A stack is chosen by `COMPOSE_FILE` in `.env`, run from the repository root. Paths inside an add-on file are relative to
the folder of `compose.yaml`, not to the add-on file:

```sh
cp deploy/compose/env.example .env
# in .env: COMPOSE_FILE=compose.yaml:deploy/compose/compose.postgres.yaml
docker compose up -d --build
```
