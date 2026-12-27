# Local Kubernetes development

These scripts run the **production Helm chart** on a local k3d cluster. There
are no separate development manifests — the same `helm/classifyre` chart that
ships to the VPS is installed with a `helm/develop/values-dev.yaml` overlay.

The API and worker run from official Bun containers with your working copy
bind-mounted read-only, so TypeScript source edits restart the pod in place.

**Web is not deployed in-cluster** (`frontend.enabled: false` in
`helm/develop/values-dev.yaml`). Run it directly on your machine instead:

```bash
cd apps/web
bun install
API_URL=http://127.0.0.1:8811 bun run dev
```

Open <http://localhost:3000>. `API_URL` points the web app's server-side
`/api/*` proxy at the API's skaffold port-forward — `NEXT_PUBLIC_API_URL`
stays the in-repo default (`/api`, same-origin) since the browser only ever
talks to your local Next server.

This used to run `next dev --turbopack` in-cluster against a bind-mounted,
hostPath-persisted source tree. Turbopack's persistent dev cache (kept around
specifically so it would survive pod restarts) repeatedly drifted from the
actual route tree and served stale 404s that no amount of self-healing fully
fixed. Running web as a normal local process sidesteps the whole class of
problem — there's no cross-restart cache to go stale in the first place.

Two modes:

| Mode            | Database                        | Demo mode                          | Use it to                                               |
| --------------- | ------------------------------- | ---------------------------------- | ------------------------------------------------------- |
| `dev` (default) | embedded Postgres in-cluster    | per `helm/develop/values-dev.yaml` | Normal feature work on throwaway local data             |
| `dev-vps-db`    | the **VPS instance's** Postgres | forced off                         | Administer the public showcase while it stays read-only |

## Sign-in (iam)

Sign-in is always on, on the dev stack too. `./scripts/dev/start.sh` deploys
the identity server with the rest (its settings are in
`helm/develop/values-dev.yaml`) and
port-forwards the identity server's service to `localhost:8280/iam` for the
local web server's (`./scripts/dev/web-iam.sh`) token calls. The browser
does not use the ingress for sign-in: the web app is not deployed in-cluster
for local dev (`frontend.enabled: false`), so no ingress routes `/iam`.
Instead it opens the local web server directly
(<http://localhost:3000/iam>, its `/iam/[...path]` proxy), which is also the
issuer in its tokens. As in production, the app forwards only the
`classifyre` realm's identity console (<http://localhost:3000/auth/console/>,
for operators: realm role `classifyre-operator`). The master realm's admin
console is on the port-forward, <http://localhost:8280/iam/admin> (user
`admin`, password in the `classifyre-iam` Secret, key `admin-password`). That
account is the identity server's own and cannot sign in to Classifyre. Classifyre's first tenant admin
is a different user, also called `admin`, in the `classifyre` realm, with a
temporary password under `bootstrap-admin-password` in the same Secret.

To add a person, create the user, then add them under **Organizations →
Default → Members**, and to a group under **Organizations → Default → Groups**.
Groups made under the realm's own **Groups** menu are not used by Classifyre;
a user in no organization sees a "not in a tenant yet" page.

Run the web app in a second terminal. Its `/iam` proxy serves
the browser and its server-side token calls need the identity server, so
`web-iam.sh` points the issuer at the local server and the token calls at
the skaffold port-forward. The script reads the web client's secret from
the cluster:

```bash
./scripts/dev/web-iam.sh
```

Live updates (scan progress, notifications, the case board) are Socket.IO
connections. The browser opens them on the web app's own address, and the
app forwards `/socket.io` to the API (`next.config.mjs`), as it does for `/api`
and `/iam`, so one address works from any device or hostname.

To open the app from another device on the same wifi, run
`bun run web:dev:lan` instead (or `LAN=1 ./scripts/dev/web-iam.sh`). It
serves on all interfaces under this machine's Bonjour name (`mac.local`, else
its LAN IP; override with `LAN_HOST=`), and registers that name and the IP as
redirect URIs on the identity client at every start. This relies on
`iam.dynamicHostname` in the dev values: the identity server and the API then
accept whichever host the browser used. It is for development only: the chart
refuses it unless `api.env.NODE_ENV` is `development`, and the API refuses to
start with it under `NODE_ENV=production`.

The `iam` database and the `classifyre-iam` Secret both outlive the release
(the identity server keeps the admin password it was first started with, so
the two must match). Workspaces made on an older dev stack without sign-in
are still in the open `classifyre` database; copy them into a tenant with
`bun src/admin.ts workspaces copy --to-tenant default --all` in the API pod.

To check every access case of the plan at once, run the persona suite. It
installs its own throwaway release next to the dev stack, so it never touches
your workspaces:

```bash
./scripts/dev/iam-personas.sh
```

## Prerequisites

Docker, the latest stable k3d, kubectl, Helm, the latest stable Skaffold, and
curl. `create-cluster.sh` and `start.sh` deliberately refuse to run against a
stale k3d or Skaffold and print the version you need — the chart uses features
that older releases silently mis-handle.

## Quick start

```bash
./scripts/dev/create-cluster.sh
./scripts/dev/start.sh
```

`create-cluster.sh` is a one-time setup: it creates the `k3d-classifyre`
cluster, mounts this checkout into the k3d node at
`/var/lib/classifyre/source`, disables Traefik, installs ingress-nginx, and
pre-creates the container-owned dependency caches, and builds and loads
`classifyre/cli:dev-local` (the published CLI image plus unixODBC, which it
predates). It pulls `classifyre/cli:latest` only if this machine has none; run
`./scripts/dev/build-cli-dev-image.sh` to pull a newer one and reload it. It is
idempotent, but it refuses to continue if an existing cluster was created
without _this_ checkout mounted — delete and recreate in that case.

`start.sh --s3` also installs a small S3 server (SeaweedFS,
`development/dev-s3`). Uploaded files and workflow results need an S3 source to
be kept in: add one with the endpoint, bucket and throwaway keys written in
`development/dev-s3/values.yaml`. The smoke test finds it by itself.

`start.sh` runs `skaffold dev --profile dev --cleanup=false`. Ctrl-C stops
watching but leaves the release and the Postgres PVC running, so your data
survives between sessions.

| Component     | Address                                          |
| ------------- | ------------------------------------------------ |
| Web (Next.js) | <http://localhost:3000> (run locally, see above) |
| API (NestJS)  | <http://localhost:8811>                          |
| PostgreSQL    | `localhost:5555`                                 |
| Mailpit       | <http://localhost:8025> (every email lands here) |
| NGINX ingress | <http://classifyre.localhost:8080/api/...>       |

The ingress only routes `/api`, `/mcp`, and socket paths now — there's no
in-cluster web to serve `/`. Both the API port-forward and the ingress reach
the same API pod; the port-forward is convenient for direct API clients and
`psql` reaches Postgres the same way.

## Editing the showcase instance

The public VPS instance runs with `DEMO_MODE=true`, so its own UI cannot create
sources or change settings. Rather than flipping the public instance out of demo
mode to administer it, run a second **local, writable** deployment against that
same database:

```bash
./scripts/dev/start-vps-db.sh          # deploy and watch
./scripts/dev/start-vps-db.sh --migrate # ...and allow schema migrations
./scripts/dev/stop-vps-db.sh           # tear down and close the tunnel
```

Web is on <http://localhost:3302>, API on <http://localhost:8812>, in namespace
`classifyre-vps-db`. The script prompts for confirmation and prints exactly what
it is about to touch first.

| Setting          | Default                         | Override         |
| ---------------- | ------------------------------- | ---------------- |
| VPS kubeconfig   | `~/.kube/config-classifyre-vps` | `KUBECONFIG_VPS` |
| VPS namespace    | `classifyre`                    | `VPS_NAMESPACE`  |
| Postgres service | `classifyre-postgres`           | `VPS_PG_SERVICE` |
| Password secret  | `classifyre-postgres-password`  | `VPS_PG_SECRET`  |

### Why it is built this way

**The tunnel is a container, not a host port-forward.** A plain
`kubectl port-forward` bound to `127.0.0.1` is unreachable from inside the k3d
node, and binding it to `0.0.0.0` would publish a production database to every
network your laptop is on. `vps-db-tunnel.sh` instead runs kubectl in a
container attached to the k3d Docker network with **no published host port**:
reachable by the cluster, and by nothing else. The chart gets that container's
IP as `postgres.external.host`.

**Two writers on one database need guardrails.** The overlay
(`helm/develop/values-dev-vps-db.yaml`) applies three:

- `worker.replicaCount: 0` — two independent pg-boss consumers on one database
  means scheduled scans and autopilot cycles can be claimed twice, and the local
  pod would launch CLI jobs into k3d for work the VPS already owns. The API pod
  is `SERVICE_ROLE=api` and starts no namespace workers, so the UI is fully
  usable with the worker at zero.
- `autoBackfill: false` — a backfill would re-embed the VPS instance's findings
  from a local pod, competing with the deployment that owns them.
- `CLASSIFYRE_AUTO_MIGRATE=false` — a checkout on a feature branch would
  otherwise apply unreleased migrations to the live database on boot. `--migrate`
  is the deliberate opt-in.

The password is read out of the VPS cluster at deploy time and passed through
the environment, so it is never written to a file in the repo.

## Script reference

| Script              | What it does                                                             |
| ------------------- | ------------------------------------------------------------------------ |
| `create-cluster.sh` | One-time: create k3d cluster, mount source, install ingress-nginx        |
| `start.sh`          | `skaffold dev` on the `dev` profile (embedded database, API/worker only) |
| `start.sh --s3`     | The same with a small S3 server, for uploads and workflow results        |
| `stop.sh`           | Uninstall the release; keeps the cluster, caches, and Postgres PVC       |
| `delete-cluster.sh` | Delete the cluster, its database, and all container-owned caches         |
| `start-vps-db.sh`   | Writable local deploy against the VPS database (opens the tunnel)        |
| `stop-vps-db.sh`    | Uninstall that release and close the tunnel                              |
| `vps-db-tunnel.sh`  | `start` / `ip` / `status` / `logs` / `stop` for the tunnel alone         |

## How the pieces fit

```
skaffold.yaml            profiles: dev, dev-vps-db
  └─ helm/classifyre     the production chart, with overlays from helm/develop/
       ├─ values-dev.yaml            source mounts, Bun containers, embedded PG
       └─ values-dev-vps-db.yaml     + external PG, DEMO_MODE=false, worker=0
```

The `dev` profile **auto-activates** on the `k3d-classifyre` kube-context. An
explicit `--profile` does not suppress auto-activation in Skaffold, so `dev` is
additionally gated on `CLASSIFYRE_VPS_DB_HOST` being empty — `start-vps-db.sh`
sets it, `start.sh` does not. Without that guard both profiles would activate
during a `dev-vps-db` run and their two `classifyre` releases would fight over
the deploy config.

Because the checkout is mounted into the API/worker/CLI containers, source
edits there never trigger an image build. Web isn't part of this cluster at
all, so its source edits just take effect on your local Next dev server's own
Fast Refresh — nothing to restart or redeploy:

| Change                          | Result                                                                |
| ------------------------------- | --------------------------------------------------------------------- |
| Web or shared frontend source   | Handled entirely by your local `next dev`; not this cluster's concern |
| API TypeScript source           | Bun restarts API and worker in their existing pods                    |
| CLI or Python schema source     | The next CLI Job picks up the changed files                           |
| `bun.lock` / `package.json`     | Pods restart; dependencies reinstall into k3d-owned caches            |
| Prisma schema                   | Pods restart; client regenerates, startup applies migrations          |
| Helm templates or a values file | Skaffold upgrades the release                                         |

## Troubleshooting

Inspect the effective pipeline for either profile:

```bash
skaffold diagnose -p dev --yaml-only
```

Restart workloads after a dependency or Prisma metadata change:

```bash
kubectl -n classifyre-dev rollout restart deployment/classifyre-api deployment/classifyre-worker
```

Check the database tunnel when `dev-vps-db` pods cannot reach Postgres:

```bash
./scripts/dev/vps-db-tunnel.sh status
./scripts/dev/vps-db-tunnel.sh logs
```

If `create-cluster.sh` reports that the cluster was created without this
checkout mounted, the k3d node is bound to a different directory. Run
`./scripts/dev/delete-cluster.sh` and create it again — the mount is fixed at
cluster-creation time and cannot be changed in place.

See also `docs/development/skaffold.md` for the architecture behind this setup.
