"""Pauses or resumes showcase workspaces. A paused one stays readable and frees its database connections.

    ./run.sh pause.py pause|resume slug…
"""

from __future__ import annotations

import sys

from sc import ADMIN, Api

root = Api(ADMIN, None)
have = {n["slug"]: n for n in root.get("namespaces")}
for slug in sys.argv[2:]:
    made = root.call("PATCH", f"namespaces/{have[slug]['id']}", {"paused": sys.argv[1] == "pause"})
    print(slug, "paused" if made.get("paused") else "running")
