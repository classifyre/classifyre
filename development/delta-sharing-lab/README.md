# Delta Sharing lab

A real Delta Sharing server next to the Classifyre dev stack, to compare the two
on the same data and to test the `DELTA_SHARING` source. Everything here is
invented: Tarnwick Outdoor (provider) shares orders and customers with Pellbrook
Logistics (recipient).

| Piece | What |
| --- | --- |
| `seed/tarnwick.py` | Delta tables `sales.customers` (2,400) and `sales.orders` (360,000, partitioned by region) into bucket `tarnwick-share` on the lab S3 |
| `seed/tarnwick_more.py` | Iceberg `tarnwick.support_tickets` (Polaris) and Postgres `tarnwick.loyalty.members` (shop-pg) |
| `compose.yaml` | OpenSharing Server 0.1.1 at `172.18.10.80:8080` (host `:18088`) on the `k3d-classifyre` network, and a `recipient` container (delta-sharing 1.5, DuckDB) |
| `opensharing/` | Its catalog (Delta only: it refuses to start on an Iceberg asset, see `evidence/`) and the S3A settings |
| `recipient/provider.sh` | Share, recipient, grant through the provider API; writes `/work/profile.json` |
| `recipient/checks.py` | The recipient's checks (predicate hints, pre-signed URLs, revoke, egress) → `work/transcript.json` |
| `setup/iam.sh`, `iam_pellbrook.sh` | Keycloak orgs `tarnwick` and `pellbrook`, groups, people (password `Tarnwick-Demo-2026`) |
| `setup/workspace.py` | Workspace `tarnwick`: the same Delta tables, Iceberg and Postgres as sources |
| `setup/govern.py` | Owners, masks, the partner's expiring grant, `shared.partners.eu_deliveries` with its EU row rule |
| `setup/classifyre_checks.py`, `connection.py` | The same questions as the partner over Classifyre → `work/classifyre-transcript.json`; Ben's TLS SQL connection |
| `setup/pellbrook.py` | Workspace `pellbrook`: the share as a `DELTA_SHARING` source, scanned |
| `recipient/self_check.sh`, `setup/self_check.py` | Tarnwick scans its own share as a source: lineage from each shared table to its lake table |
| `setup/psql.sh` | psql in a workspace's schema (`WS=tarnwick setup/psql.sh -c '…'`) |
| `bridge/` | The other way round: a Delta Sharing server answering from Ben's SQL connection (see `bridge/README.md`) |
| `recipient/bridge_read.py` | The official client reads through the bridge → `work/bridge/transcript.json` |

## Run

Needs the dev stack and `development/lakehouse-lab` up, and an OpenSharing build
(`OPENSHARING_JAR` in `.env`, from `github.com/opensharing-io/opensharing`).

```bash
cd development/delta-sharing-lab
kubectl apply -f k8s-services.yaml        # lab-opensharing inside the cluster
docker compose up -d
docker compose exec recipient sh /work/provider.sh
docker compose exec recipient python /work/checks.py
cd setup
./iam.sh && ./iam_pellbrook.sh
uv run --with httpx --with pyarrow python workspace.py --scan
uv run --with httpx --with pyarrow python govern.py
uv run --with httpx --with pyarrow python classifyre_checks.py
uv run --with httpx --with pyarrow python pellbrook.py --scan
docker compose exec recipient sh /work/self_check.sh
uv run --with httpx --with pyarrow python self_check.py --scan
```

Copy `recipient/*.sh` and `*.py` into `work/` first: the recipient container
mounts only `work/`.

The activation link in `provider.sh` is single-use: fetch it once.
