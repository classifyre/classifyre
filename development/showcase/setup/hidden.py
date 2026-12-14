"""Which columns of a workspace's shared datasets nobody can see: ./run.sh hidden.py <slug>…"""

from __future__ import annotations

import sys

from sc import Api

for slug in sys.argv[1:]:
    api = Api("helena.brandt", slug)
    for name, table in api.tables().items():
        if name.startswith("shared."):
            print(slug, name, {c["name"]: c.get("mask") or c.get("access") or "open" for c in table["columns"]})
