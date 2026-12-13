# Classifyre environment profiles

Internal deployment overlays for the chart in `../classifyre/`. These are the
maintainers' own environments — **not** part of the published chart. External
deployments should start from `../classifyre/values-production.example.yaml`
instead (see the chart [README](../classifyre/README.md)).

| File | Target | Notes |
| --- | --- | --- |
| `values-dev.yaml` | local k3d (`classifyre-dev` ns) | Source mounts, Bun containers, embedded Postgres. Used by `skaffold.yaml` (`dev` profile) and `scripts/dev/start.sh`. |
| `values-dev-vps-db.yaml` | local k3d against the VPS database | Layered **on top of** `values-dev.yaml`. Used by `scripts/dev/start-vps-db.sh` only; not usable alone. |
| `values-vps.yaml` | single-node VPS showcase (`classifyre` ns, NodePort 30100) | Public read-only instance. Deployed by CI (`Release`, or `Deploy Showcase` by hand) and `scripts/demo-deployment.sh`. The node budget is documented inside the file. |
| `values-vps-preview.yaml` | single-node VPS, one branch at a time (`preview-<branch>` ns, no public address) | Shares the node with the showcase on reduced requests. Installed, tested and removed by CI (`Preview`) through `scripts/preview.sh`. |
| `values-openshift-sandbox.yaml` | Red Hat Developer Sandbox (OpenShift) | Layered **on top of** `../classifyre/values-openshift.example.yaml`. To test the chart under OpenShift's default policy, by hand only; the install command is in the file. |

They are passed with `-f` against the chart, e.g.:

```bash
helm upgrade --install classifyre ./helm/classifyre \
  -n classifyre-dev \
  -f ./helm/develop/values-dev.yaml
```
