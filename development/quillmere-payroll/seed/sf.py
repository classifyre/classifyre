"""A small Salesforce REST client for the Quillmere kit.

Two logins, never swapped: ``writer`` is used by the seed and teardown scripts
only; ``reader`` is the one Classifyre itself uses. Credentials come from the
gitignored ``.env`` beside this folder and are never printed.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any, Literal

import httpx

API = "v66.0"
ENV = Path(__file__).resolve().parent.parent / ".env"

Login = Literal["writer", "reader"]


def env() -> dict[str, str]:
    out: dict[str, str] = {}
    for line in ENV.read_text().splitlines():
        if line.strip() and not line.startswith("#"):
            key, _, value = line.partition("=")
            out[key.strip()] = value.strip()
    return out


class SalesforceError(RuntimeError):
    """What Salesforce answered; never holds what was sent."""

    def __init__(self, status: int, text: str, where: str) -> None:
        super().__init__(f"{where} -> {status} {text[:500]}")
        self.status = status
        self.text = text


class Salesforce:
    def __init__(self, login: Login) -> None:
        cfg = env()
        prefix = f"SF_{login.upper()}"
        self.login = login
        response = httpx.post(
            f"{cfg['SF_INSTANCE_URL']}/services/oauth2/token",
            data={
                "grant_type": "client_credentials",
                "client_id": cfg[f"{prefix}_CLIENT_ID"],
                "client_secret": cfg[f"{prefix}_CLIENT_SECRET"],
            },
            timeout=30,
        )
        if response.status_code >= 400:
            raise SalesforceError(response.status_code, response.text, f"{login} sign-in")
        body = response.json()
        self.instance = str(body["instance_url"]).rstrip("/")
        self.identity_url = str(body.get("id") or "")
        self.scope = str(body.get("scope") or "")
        self.http = httpx.Client(
            headers={"Authorization": f"Bearer {body['access_token']}"}, timeout=60
        )

    def get(self, path: str, **params: Any) -> Any:
        url = path if path.startswith("http") else f"{self.instance}/services/data/{API}/{path}"
        response = self.http.get(url, params=params or None)
        if response.status_code >= 400:
            raise SalesforceError(response.status_code, response.text, f"GET {path}")
        return response.json()

    def query(self, soql: str, *, tooling: bool = False) -> list[dict[str, Any]]:
        data = self.get("tooling/query" if tooling else "query", q=soql)
        rows = list(data["records"])
        while data.get("nextRecordsUrl"):
            data = self.get(f"{self.instance}{data['nextRecordsUrl']}")
            rows += data["records"]
        return rows
