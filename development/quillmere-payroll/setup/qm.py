"""The Quillmere demo's people, over the Kestrel & Finch demo's API client."""

from __future__ import annotations

import os
import sys
from pathlib import Path

os.environ.setdefault("ORG", "quillmere-payroll")
os.environ.setdefault("WORKSPACE", "quillmere-renewals")
os.environ.setdefault("KF_PASSWORD", "Quillmere-Demo-2026")
KIT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(KIT.parent / "kestrel-finch" / "setup"), str(KIT / "seed")]

from kf import WS, Api, ApiError  # noqa: E402

__all__ = ["ADMIN", "KIT", "OWNER", "PEOPLE", "STEWARD", "WS", "Api", "ApiError", "groups", "user_ref"]

#: username → (name, group, what they do)
PEOPLE = {
    "mara.voss": ("Mara Voss", "/admins", "IT lead, tenant admin"),
    "idris.bello": ("Idris Bello", "/data-platform", "Data engineer, owns the sources"),
    "lena.hartog": ("Lena Hartog", "/privacy-office", "Privacy lead, steward"),
    "nora.castell": ("Nora Castell", "/revops", "Revenue operations analyst"),
    "caleb.ruiz": ("Caleb Ruiz", "/sales/sales-west", "Account executive, West"),
    "yuki.tanabe": ("Yuki Tanabe", "/finance", "Finance analyst"),
}
ADMIN, OWNER, STEWARD = "mara.voss", "idris.bello", "lena.hartog"


def groups() -> dict[str, str]:
    found = Api(ADMIN, None).call("GET", "namespaces/owning-groups")
    return {g["path"]: g["id"] for g in found}


def user_ref(username: str) -> str:
    found = Api(ADMIN).call("GET", f"governance/principals?q={username.split('.')[0]}")
    return next(p["ref"] for p in found if p["ref"].startswith("user:"))
