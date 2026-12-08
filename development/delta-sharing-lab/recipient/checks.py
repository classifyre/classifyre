"""Recipient-side checks against OpenSharing Server 0.1.1, run in the recipient
container. Each check prints what it ran and what came back, and everything is
written to /work/transcript.json so the video can replay real output.

  docker compose exec -T recipient python /work/checks.py
"""

from __future__ import annotations

import json
import subprocess
import time

import delta_sharing
import duckdb
import requests

PROFILE = "/work/profile.json"
PROVIDER = "http://lab-opensharing.classifyre-dev.svc:8080/api/1.0/opensharing/provider"
PH = {"Authorization": "Bearer tarnwick-provider-local-token", "Content-Type": "application/json"}

p = json.load(open(PROFILE))
BASE = p["endpoint"]
H = {"Authorization": f"Bearer {p['bearerToken']}"}
transcript: list[dict] = []


def step(name: str, cmd: str, out: str, **facts: object) -> None:
    print(f"\n### {name}\n$ {cmd}\n{out}")
    if facts:
        print("facts:", json.dumps(facts, default=str))
    transcript.append({"name": name, "cmd": cmd, "out": out, "facts": facts})


def query(table: str, body: dict) -> list[dict]:
    r = requests.post(
        f"{BASE}/shares/partner_share/schemas/sales/tables/{table}/query", headers=H, json=body,
        timeout=60,
    )
    r.raise_for_status()
    return [json.loads(line) for line in r.text.splitlines() if line]


def files(lines: list[dict]) -> list[dict]:
    return [line["file"] for line in lines if "file" in line]


# 1. Plain HTTP and the token in the clear.
v = subprocess.run(
    ["curl", "-sv", "-o", "/dev/null", f"{BASE}/shares", "-H", f"Authorization: Bearer {p['bearerToken']}"],
    capture_output=True, text=True,
)
wire = [ln for ln in v.stderr.splitlines() if ln.startswith(("> GET", "> Host", "> Authorization", "< HTTP"))]
wire = [ln if "Authorization" not in ln else ln[:40] + "…" for ln in wire]
step("plain-http", f"curl -v {BASE}/shares", "\n".join(wire), scheme=BASE.split(":")[0])

# 2. What one token opens: the whole share.
client = delta_sharing.SharingClient(PROFILE)
tables = [f"{t.share}.{t.schema}.{t.name}" for t in client.list_all_tables()]
step("catalog", "client.list_all_tables()", "\n".join(tables), tables=len(tables))

# 3. Row filter: ask for EU customers only.
eu = query("customers", {"predicateHints": ["region = 'EU'"], "limitHint": 10})
meta = next(line["metaData"] for line in eu if "metaData" in line)
step(
    "predicate-hint-customers",
    "POST …/customers/query {predicateHints:[\"region = 'EU'\"], limitHint: 10}",
    "\n".join(f"file {f['size']:>7} bytes  …{f['url'].split('?')[0][-44:]}" for f in files(eu)),
    files=len(files(eu)), bytes=sum(f["size"] for f in files(eu)), location=meta.get("location"),
)

# 4. Same hint on the region-partitioned orders table.
oeu = query("orders", {"predicateHints": ["region = 'EU'"]})
oall = query("orders", {})
step(
    "predicate-hint-orders",
    "POST …/orders/query {predicateHints:[\"region = 'EU'\"]}",
    "\n".join(
        f"file {f['size']:>8} bytes  region={f.get('partitionValues', {}).get('region')}"
        for f in files(oeu)
    ),
    files_hint=len(files(oeu)), files_all=len(files(oall)),
    bytes_hint=sum(f["size"] for f in files(oeu)), bytes_all=sum(f["size"] for f in files(oall)),
)

# 5. Load it like a recipient does: every column, every row.
df = delta_sharing.load_as_pandas(f"{PROFILE}#partner_share.sales.customers")
sample = df[["full_name", "email", "iban", "region"]].head(4).to_string(index=False)
step(
    "load-as-pandas",
    "delta_sharing.load_as_pandas('profile.json#partner_share.sales.customers')",
    f"{len(df)} rows, {len(df.columns)} columns\n{sample}",
    rows=len(df), regions=sorted(df["region"].unique()), emails_clear=int(df["email"].notna().sum()),
    ibans_clear=int(df["iban"].notna().sum()),
)

# 6. A pre-signed URL is a bearer capability: no token needed.
url = files(eu)[0]["url"]
r = requests.get(url, timeout=30)
with open("/tmp/f.parquet", "wb") as fh:
    fh.write(r.content)
tbl = duckdb.connect().execute(
    "SELECT count(*), count(email), min(email) FROM read_parquet('/tmp/f.parquet')"
).fetchone()
step(
    "presigned-no-token",
    "curl -o f.parquet '<file url>'   # no Authorization header",
    f"HTTP {r.status_code}  {len(r.content)} bytes\nrows={tbl[0]} emails={tbl[1]}  e.g. {tbl[2]}",
    status=r.status_code, bytes=len(r.content),
    expires=url.split("X-Amz-Expires=")[1].split("&")[0] if "X-Amz-Expires=" in url else None,
)

# 7. Revoke the recipient's access. Does the URL it already holds still work?
rv = requests.patch(
    f"{PROVIDER}/shares/partner_share/permissions", headers=PH,
    json={"changes": [{"recipientName": "pellbrook", "remove": ["SELECT"]}]}, timeout=30,
)
after_api = requests.post(
    f"{BASE}/shares/partner_share/schemas/sales/tables/customers/query", headers=H, json={},
    timeout=30,
)
time.sleep(2)
after_url = requests.get(url, timeout=30)
step(
    "revoke",
    "PATCH …/shares/partner_share/permissions {remove: SELECT}  then retry both",
    f"revoke: HTTP {rv.status_code}\nprotocol query: HTTP {after_api.status_code}\n"
    f"old file URL:   HTTP {after_url.status_code}  {len(after_url.content)} bytes",
    api=after_api.status_code, url=after_url.status_code,
)
requests.patch(
    f"{PROVIDER}/shares/partner_share/permissions", headers=PH,
    json={"changes": [{"recipientName": "pellbrook", "add": ["SELECT"]}]}, timeout=30,
)

# 8. Egress for one question: EU revenue by month.
need = sum(f["size"] for f in files(oeu))
step(
    "egress",
    "SUM(amount_eur) by month, EU only",
    f"downloaded {need:,} bytes in {len(files(oeu))} file(s) to answer a 24-row question",
    bytes=need,
)

json.dump(transcript, open("/work/transcript.json", "w"), indent=1, default=str)
print("\nwrote /work/transcript.json")
