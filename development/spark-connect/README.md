# Spark for the dev stack

One small Spark Connect server, deployed by `skaffold dev` (the `spark-connect`
release of its `dev` profile), for trying workflows that run on Spark
(docs/prd/WF-workflows.md §5b). An nginx beside it does what Spark's own server
cannot: TLS, and a token.

|                          |                                                                           |
| ------------------------ | ------------------------------------------------------------------------- |
| Address (in the cluster) | `spark-connect.classifyre-dev.svc:443`                                    |
| Spark version            | `4.3.0` (`values.yaml`)                                                   |
| Token, CA certificate    | made by Helm on the first install and kept, in the Secret `spark-connect` |
| Size                     | two tasks at a time, 1.5 GB heap, 512 MB requested, 2.5 GB at most        |

To add it as a source, take the token and the certificate from the Secret:

```bash
kubectl -n classifyre-dev get secret spark-connect -o jsonpath='{.data.token}' | base64 -d
kubectl -n classifyre-dev get secret spark-connect -o jsonpath='{.data.ca\.crt}' | base64 -d
```

The smoke test does the same by itself: `scripts/smoke/seed.sh` hands both to
`apps/e2e/tests/smoke.spec.ts`, which adds the source, tries a wrong token and
runs a workflow on it.

For a new token and certificate, delete the Secret and let Skaffold deploy
again. Sources that use the old ones then need the new ones.
