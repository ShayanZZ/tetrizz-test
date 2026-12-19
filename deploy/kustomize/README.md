# deploy/kustomize

The Helm chart (`deploy/helm/tetrizz`) rendered once into plain manifests, with three overlays on top. Use it when you
want Kustomize, or a tool that reads Kustomize, and no Helm; use the chart itself when you want its options (network
policies, monitoring, the CloudNativePG database and its backups).

| Path                                    | What it is                                                                                                                                          |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `values.yaml`                           | The chart values the base is rendered from: two server pods and an autoscaler, an Ingress, PostgreSQL and Valkey held by Secrets you make.          |
| `base/`                                 | What `helm template` makes of those values, one file per resource. **Generated**: never edit it, a CI check refuses a base that is not the chart's. |
| `overlays/dev`, `staging`, `production` | A namespace that enforces the restricted Pod Security profile, an environment label, the host name, the pod counts and the images.                  |

```sh
kubectl apply -k deploy/kustomize/overlays/production      # or: kustomize build deploy/kustomize/overlays/production
npm run kustomize:render                                   # after changing the chart or values.yaml (needs helm)
```

Before the first apply, make the two Secrets in the overlay's namespace: `tetrizz-postgres` (key `DATABASE_URL`) and
`tetrizz-valkey` (key `REDIS_URL`). The overlays hold no Secret, on purpose. Change the host names in the overlays, and
before you rely on production, replace the image tags by digests (the comment in `overlays/production/kustomization.yaml`
says how).

What the base leaves out: network policies, monitoring objects and the in-cluster database. Add them with the chart
(`deploy/helm/tetrizz`) rather than by hand, so that they stay the chart's. `deploy/gitops/` has Argo CD and Flux examples
that read these overlays or the chart.
