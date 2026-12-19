# deploy/gitops

Examples for the two GitOps tools, each in two forms: the Kustomize overlays of `deploy/kustomize`, or the Helm chart with
the values written in the example. Replace the repository address (`https://github.com/shayanzz/tetrizz.git`) by that of
your copy, and the host name by yours. `python3 tests/harness/check_chart.py` checks them against the tools' own schemas, the
overlays and the chart.

| File                                 | What it does                                                                                              |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| `argocd/application-production.yaml` | An Argo CD `Application` on the production overlay, at a release tag, syncing by itself.                  |
| `argocd/application-helm.yaml`       | An Argo CD `Application` on the chart, with the values in the file.                                       |
| `argocd/applicationset.yaml`         | One `ApplicationSet` for the three overlays: dev and staging follow `main`; production waits for a click. |
| `flux/gitrepository.yaml`            | The Flux source: this repository at a release tag.                                                        |
| `flux/kustomization-production.yaml` | A Flux `Kustomization` on the production overlay, waiting for the server Deployment to be ready.          |
| `flux/helmrelease.yaml`              | A Flux `HelmRelease` on the chart, with the values in the file and a rollback on a failed upgrade.        |

Production follows a release tag in every example, never a branch: it changes when you move the tag. The Secrets the server
reads are not in Git; make them yourself or with External Secrets or Sealed Secrets. Versions the schemas and the examples
were written against (read on 17 December 2026): Argo CD 3.6.7, Flux 2.10.2.
