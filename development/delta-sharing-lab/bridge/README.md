# Delta Sharing bridge (a recipe, not a feature)

`classifyre_delta_bridge.py` answers the Delta Sharing protocol from one
Classifyre SQL connection, so a tool that only reads Delta Shares (pandas'
`delta_sharing`, Spark) gets tables with Classifyre's masks, row filters and
read record already applied. Classifyre does not ship or run it.

How to set it up, what it does and what it does not: the docs page
[Serve governed tables over Delta Sharing](../../../apps/documentation/docs/sql-connections/delta-sharing-bridge.mdx).

In this lab:

```bash
# from development/delta-sharing-lab
uv run --with cryptography --with pyarrow python bridge/classifyre_delta_bridge.py \
  --make-cert work/bridge --host host.docker.internal --host localhost
uv run --with pyarrow python bridge/classifyre_delta_bridge.py --new-token   # → bridge.json
CLASSIFYRE_SQL_PASSWORD=… uv run --with "psycopg[binary]" --with pyarrow \
  python bridge/classifyre_delta_bridge.py --config work/bridge/bridge.json
docker compose exec -e SSL_CERT_FILE=/work/bridge/ca.pem -e REQUESTS_CA_BUNDLE=/work/bridge/ca.pem \
  recipient python /work/bridge_read.py
```
