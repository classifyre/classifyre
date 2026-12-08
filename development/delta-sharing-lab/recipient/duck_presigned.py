import json, requests, duckdb
p = json.load(open("/work/profile.json"))
H = {"Authorization": f"Bearer {p['bearerToken']}"}
r = requests.post(f"{p['endpoint']}/shares/partner_share/schemas/sales/tables/orders/query", headers=H, json={})
files = [json.loads(l)["file"] for l in r.text.splitlines() if l and "file" in json.loads(l)]
url = files[0]["url"]
print("HEAD", requests.head(url).status_code, "GET range", requests.get(url, headers={"Range": "bytes=0-3"}).status_code)
con = duckdb.connect(); con.execute("INSTALL httpfs; LOAD httpfs")
print(duckdb.__version__)
print(con.execute("SELECT count(*), any_value(sku) FROM read_parquet(?)", [url]).fetchone())
con.execute("SET enable_http_logging=true")
