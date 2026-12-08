import json, requests
p = json.load(open("/work/profile.json"))
H = {"Authorization": f"Bearer {p['bearerToken']}"}
hint = {"op": "equal", "children": [
    {"op": "column", "name": "region", "valueType": "string"},
    {"op": "literal", "value": "EU", "valueType": "string"}]}
for body in ({"jsonPredicateHints": json.dumps(hint)}, {"jsonPredicateHints": json.dumps(hint), "limitHint": 5}):
    r = requests.post(f"{p['endpoint']}/shares/partner_share/schemas/sales/tables/orders/query", headers=H, json=body)
    fs = [json.loads(l)["file"] for l in r.text.splitlines() if l and "file" in json.loads(l)]
    print(r.status_code, list(body), [(f["partitionValues"]["region"], f["size"]) for f in fs])
