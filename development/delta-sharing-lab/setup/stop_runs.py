"""Stop every running scan in the Tarnwick workspace."""
from tw import as_admin
admin = as_admin()
for r in admin.call("GET", "runners")["runners"]:
    if r["status"] in ("PENDING", "RUNNING", "QUEUED"):
        admin.call("PATCH", f"runners/{r['id']}/stop")
        print("stopped", r["id"], r.get("sourceName") or r.get("sourceId"))
