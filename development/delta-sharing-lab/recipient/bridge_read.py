"""Pellbrook's Delta Sharing tool reads Classifyre answers through the bridge.

    docker compose exec -e SSL_CERT_FILE=/work/bridge/ca.pem \
        -e REQUESTS_CA_BUNDLE=/work/bridge/ca.pem recipient python /work/bridge_read.py

The official delta-sharing client (load_as_pandas), unchanged: it does not know
Classifyre is behind the endpoint.
"""

import json

import delta_sharing
import pandas as pd

PROFILE = "/work/bridge/profile.json"
pd.set_option("display.width", 140)

client = delta_sharing.SharingClient(PROFILE)
tables = [f"{t.share}.{t.schema}.{t.name}" for t in client.list_all_tables()]
print("tables:", tables)

recent = delta_sharing.load_as_pandas(f"{PROFILE}#pellbrook.deliveries.recent_orders")
print(f"\nrecent_orders: {len(recent)} rows")
print(recent.head(4).to_string(index=False))
emails = recent["customer_email"].astype(str)
print("\nregions:", sorted(recent["region"].unique().tolist()))
print("e-mail addresses with an @:", int(emails.str.contains("@").sum()))

revenue = delta_sharing.load_as_pandas(f"{PROFILE}#pellbrook.deliveries.monthly_eu_revenue")
print(f"\nmonthly_eu_revenue: {len(revenue)} rows")
print(revenue.head(3).to_string(index=False))

json.dump(
    {
        "tables": tables,
        "recent_rows": len(recent),
        "recent_head": recent.head(4).astype(str).to_dict("records"),
        "regions": sorted(recent["region"].unique().tolist()),
        "emails_with_at": int(emails.str.contains("@").sum()),
        "revenue_rows": len(revenue),
        "revenue_head": revenue.head(3).astype(str).to_dict("records"),
    },
    open("/work/bridge/transcript.json", "w"),
    indent=1,
)
