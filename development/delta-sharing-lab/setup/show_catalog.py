import os, sys, json
os.environ.setdefault("WORKSPACE", sys.argv[1]); os.environ.setdefault("ORG", sys.argv[1])
from tw import Api
a = Api(sys.argv[2])
cat = a.catalog()
for name, t in sorted(cat.items()):
    cols = [(c["name"], c.get("access"), c.get("mask")) for c in t.get("columns", [])]
    print(name, "canQuery=", t.get("canQuery"), cols)
r = a.call("POST", "search/findings", json={"filters": {}, "page": {"limit": 1}})
print("findings total", r.get("total"))
