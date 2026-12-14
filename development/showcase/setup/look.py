"""What a workspace holds: its tables, how columns show, and findings by type.

    development/showcase/run.sh look.py <slug>
"""
import sys
from collections import Counter

from sc import ADMIN, Api, Workspace

api = Api(ADMIN, sys.argv[1])
for name, table in sorted(api.tables().items()):
    print(name, "| query" if table.get("canQuery") else "| no query")
    for column in table.get("columns", []):
        note = [str(v) for k, v in column.items() if k in ("classification", "access", "mask", "maskKind") and v]
        if [n for n in note if n not in ("show", "clear")]:
            print("     ", column["name"], *note)
found, skip = [], 0
while True:
    page = api.post("search/findings", {"filters": {}, "page": {"limit": 200, "skip": skip}})["findings"]
    found += page
    skip += 200
    if len(page) < 200 or skip > 6000:
        break
count = Counter((f.get("asset", {}).get("name") or f.get("assetName"), f["findingType"], f.get("severity")) for f in found)
for (asset, kind, severity), n in sorted(count.items(), key=lambda x: str(x)):
    sample = next(f for f in found if (f.get("asset", {}).get("name") or f.get("assetName"), f["findingType"], f.get("severity")) == (asset, kind, severity))
    print(f"{n:5} {asset} · {kind} · {severity} · e.g. {str(sample.get('matchedContent'))[:50]!r}")
