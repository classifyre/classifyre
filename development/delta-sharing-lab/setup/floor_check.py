"""A shared dataset never shows more than its inputs: loosening customer_email
is refused with INHERITED_FLOOR, whoever asks (tenant admin included).

    uv run --with httpx --with pyarrow python setup/floor_check.py jonas.huber
"""
import sys
from tw import Api
who = sys.argv[1]
api = Api(who)
aid = next(d["assetId"] for d in api.call("GET", "shared-datasets") if d["name"] == "eu_deliveries")
for col, body in [("customer_email", {"access": "mask", "maskKind": "hash"}), ("customer_email", {"access": "clear"})]:
    try:
        api.call("PUT", f"assets/{aid}/columns/{col}", json=body); print(who, col, body, "OK")
    except Exception as e:
        print(who, col, body, "REFUSED", str(e)[:300])
