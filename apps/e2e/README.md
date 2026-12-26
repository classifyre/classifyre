# Smoke test

One Playwright test of an install with sign-in on. CI runs it on the all-in-one
image, on OpenShift (MicroShift inside the runner,
`.github/workflows/openshift.yml`) and on a preview of the branch on the VPS
(`.github/workflows/preview.yml`) for every push:

1. Nothing answers without signing in.
2. An admin signs in, creates a workspace in the UI.
3. A local folder source scans a mounted file (`docker/fixtures/smoke`), and
   the file shows up as an asset with at least one finding.
4. A viewer does not see the workspace until the admin gives their group the
   viewer role on it; then they see and read it, and cannot change it.
5. SQL over tables is off until the admin turns it on; then the admin queries
   the fixture's `orders.csv` on the SQL page, exports it to Excel and CSV, and
   is refused a file read. The viewer sees the table locked until their group
   gets the Data reader role on that one table, then queries it from the
   asset's Data tab, and cannot export it.
6. A workflow, made on its page, builds a table out of `orders.csv`; once its
   check is over the admin queries it. A Data Product linked to a second table
   of it gets that table from the next run, is published by it and is queried.
   The all-in-one image keeps the results itself. On Kubernetes they go to an S3
   source of the install's own small S3 server (`development/dev-s3`,
   `SMOKE_S3_*` from the seed), after a test that also names a bucket that is
   not there. Without one the workflow is only tested.
7. Where a Spark is present (`SMOKE_SPARK_*` is set: the dev stack's
   `development/spark-connect`), it is added as a source. A wrong token fails
   its connection test, the right one passes. A workflow chosen to run on it
   gets the customers with their addresses masked and writes a table, which
   the page of the Spark source links to. Somebody
   who may write workflows but was not given that source is refused.
8. Where the SQL gateway has a public address (`SMOKE_PSQL` is set), `psql`
   signs in with the command copied from the "Connect a tool" dialog and
   counts the rows.

Selectors are `data-testid` attributes or the identity server's own form ids,
never visible text, so translations cannot break it.

## Run it against the local dev stack

The dev stack must be running (`./scripts/dev/start.sh --s3`; without `--s3`
there is nowhere to keep results, and the Data Product step is left out)
and the web app on `localhost:3000`.

```bash
NS=classifyre-dev RELEASE=classifyre BASE_URL=http://localhost:3000 scripts/smoke/seed.sh
cd apps/e2e && npx playwright install chromium && npx playwright test
NS=classifyre-dev RELEASE=classifyre scripts/smoke/teardown.sh
```

`seed.sh` makes the ConfigMap with the file (mounted into scan jobs at
`/mnt/corpora/smoke` by `api.localFolders`), two people in the identity server
(`smoke-admin` in the tenant's `admins` group, `smoke-viewer` in a new
`smoke-viewers` group) with new passwords, and writes `apps/e2e/.env`. The test
deletes its workspace; `teardown.sh` removes the rest.

`SMOKE_PSQL` is the start of a `docker run` of an image with `psql`, e.g.
`docker run --rm -e PGPASSWORD -e CA -e SQL postgres:18`.

## In CI

The preview is a fresh install in a namespace of the branch's own. It is seeded,
tested, restarted and checked again, and then removed with its database, volumes
and images (`scripts/preview.sh`), so every run starts empty and nothing stays
on the node it shares with the showcase. Run it by hand with **Actions →
Preview**; the box keeps it running for 24 hours.
