"""A made-up company directory for the dev stack, and people who sign in through it.

The "directory" is a second realm on the dev identity server, connected to a
throwaway tenant the way "Connecting a company directory" describes. Everything
made here is named `trust-smoke`. `python directory.py down` removes it all but
the empty tenant: Classifyre keeps a tenant closed when its organization is
made again under the same alias, so the next run needs the same one.
"""

from __future__ import annotations

import base64
import hashlib
import json
import re
import secrets
import subprocess
import sys
import time
from html import unescape
from typing import Any
from urllib.parse import parse_qs, urljoin, urlsplit

import httpx

CONTEXT, NS = "k3d-classifyre", "classifyre-dev"
KC = "http://localhost:8280/iam"
IN_CLUSTER = "http://classifyre-iam:8080/iam"
REALM = "classifyre"
NAME = "trust-smoke"  # the directory's realm, the tenant, the provider and the test client
OTHER = f"{NAME}-other"  # the same directory, as a provider that is not the tenant's
REDIRECT = "http://localhost:18999/cb"
PASSWORD = secrets.token_hex(16)  # new on every run; `up` sets it
PEOPLE = ("leaver.group", "leaver.disabled", "leaver.deleted", "stays.here")
GROUP = "analysts"


def kubectl(*args: str, stdin: str | None = None) -> str:
    command = ["kubectl", "--context", CONTEXT, "-n", NS, *args]
    done = subprocess.run(command, input=stdin, capture_output=True, text=True)
    if done.returncode:
        raise RuntimeError(f"kubectl {' '.join(args[:3])}: {done.stderr[:500]}")
    return done.stdout


class Admin:
    """The identity server's admin API for one realm."""

    def __init__(self, realm: str) -> None:
        self.realm, self.http = realm, httpx.Client(timeout=60)
        raw = kubectl("get", "secret", "classifyre-iam", "-o", "jsonpath={.data.admin-password}")
        self.password, self.token, self.until = base64.b64decode(raw).decode(), "", 0.0

    def raw(self, method: str, path: str, body: Any = None) -> httpx.Response:
        if time.monotonic() > self.until:
            login = {"grant_type": "password", "client_id": "admin-cli", "username": "admin"}
            reply = self.http.post(
                f"{KC}/realms/master/protocol/openid-connect/token",
                data=login | {"password": self.password},
            ).raise_for_status()
            self.token, self.until = reply.json()["access_token"], time.monotonic() + 30
        headers = {"Authorization": f"Bearer {self.token}"}
        return self.http.request(method, f"{KC}/admin/realms{path}", headers=headers, json=body)

    def call(self, method: str, path: str, body: Any = None, ok: tuple[int, ...] = ()) -> Any:
        reply = self.raw(method, f"/{self.realm}{path}", body)
        if reply.status_code >= 400:
            if reply.status_code in ok:
                return None
            raise RuntimeError(f"{method} {path}: {reply.status_code} {reply.text[:300]}")
        return reply.json() if reply.content else None

    def find(self, path: str, field: str, value: str) -> dict[str, Any] | None:
        items = self.call("GET", f"{path}{'&' if '?' in path else '?'}max=1000") or []
        return next((item for item in items if item.get(field) == value), None)

    def ensure(self, path: str, field: str, value: str, body: dict[str, Any] | None = None) -> str:
        if not (found := self.find(path, field, value)):
            self.call("POST", path, {field: value} | (body or {}))
            found = self.find(path, field, value)
        assert found, f"could not create {value} at {path}"
        return str(found["id"])

    def user(self, name: str) -> str:
        first, last = name.split(".")
        body = {
            "enabled": True,
            "emailVerified": True,
            "email": f"{name}@example.com",
            "firstName": first.title(),
            "lastName": last.title(),
        }
        user = self.ensure("/users", "username", name, body)
        self.call("PUT", f"/users/{user}", {"enabled": True})
        credential = {"type": "password", "value": PASSWORD, "temporary": False}
        self.call("PUT", f"/users/{user}/reset-password", credential)
        return user


def remove_people(iam: Admin) -> None:
    for person in (*PEOPLE, "trust.admin"):
        if user := iam.find(f"/users?username={person}&exact=true", "username", person):
            iam.call("DELETE", f"/users/{user['id']}")


def up() -> None:
    directory, iam = Admin(NAME), Admin(REALM)
    remove_people(iam)  # so that everyone's first sign-in is a first one
    if directory.raw("GET", f"/{NAME}").status_code == 404:
        directory.raw("POST", "", {"realm": NAME, "enabled": True}).raise_for_status()
    group = directory.ensure("/groups", "name", GROUP)
    for person in PEOPLE:
        directory.call("PUT", f"/users/{directory.user(person)}/groups/{group}")
    secret = secrets.token_hex(16)
    client = directory.ensure("/clients", "clientId", "classifyre")
    directory.call(
        "PUT",
        f"/clients/{client}",
        directory.call("GET", f"/clients/{client}")
        | {
            "publicClient": False,
            "standardFlowEnabled": True,
            "secret": secret,
            "redirectUris": [
                f"{KC}/realms/{REALM}/broker/{alias}/endpoint" for alias in (NAME, OTHER)
            ],
        },
    )
    groups_claim = {
        "protocol": "openid-connect",
        "protocolMapper": "oidc-group-membership-mapper",
        "config": {"full.path": "true", "claim.name": "groups", "id.token.claim": "true"},
    }
    directory.ensure(f"/clients/{client}/protocol-mappers/models", "name", "groups", groups_claim)

    # Classifyre's side: a tenant with an admins group and one mapped group.
    org = iam.ensure("/organizations", "alias", NAME, {"name": NAME, "enabled": True})
    groups = f"/organizations/{org}/groups"
    admins = iam.ensure(groups, "name", "admins")
    iam.ensure(groups, "name", GROUP)
    admin = iam.user("trust.admin")
    iam.call("POST", f"/organizations/{org}/members", admin, ok=(409,))
    iam.call("PUT", f"{groups}/{admins}/members/{admin}", {}, ok=(409,))

    cli = iam.ensure("/clients", "clientId", NAME, {"publicClient": True})
    iam.call(
        "PUT",
        f"/clients/{cli}",
        iam.call("GET", f"/clients/{cli}")
        | {
            "standardFlowEnabled": True,
            "directAccessGrantsEnabled": True,
            "fullScopeAllowed": False,
            "redirectUris": [REDIRECT],
        },
    )
    for kind, scope in (("default", "classifyre"), ("optional", "organization")):
        found = iam.find("/client-scopes", "name", scope)
        assert found
        iam.call("PUT", f"/clients/{cli}/{kind}-client-scopes/{found['id']}", ok=(409,))

    oidc = f"realms/{NAME}/protocol/openid-connect"
    provider = {
        "alias": NAME,
        "displayName": "Trust smoke directory",
        "providerId": "oidc",
        "enabled": True,
        "trustEmail": True,
        "config": {
            "clientId": "classifyre",
            "clientSecret": secret,
            "clientAuthMethod": "client_secret_post",
            "authorizationUrl": f"{KC}/{oidc}/auth",
            "tokenUrl": f"{IN_CLUSTER}/{oidc}/token",
            "jwksUrl": f"{IN_CLUSTER}/{oidc}/certs",
            "useJwksUrl": "true",
            "validateSignature": "true",
            "disableUserInfo": "true",
            "syncMode": "FORCE",
            "defaultScope": "openid profile email",
        },
    }
    for alias in (OTHER, NAME):
        path = f"/identity-provider/instances/{alias}"
        if iam.call("GET", path, ok=(404,)) is None:
            iam.call("POST", "/identity-provider/instances", provider | {"alias": alias})
        else:
            iam.call("PUT", path, iam.call("GET", path) | {"config": provider["config"]})
    linked = iam.call("GET", f"/organizations/{org}/identity-providers") or []
    if NAME not in [item["alias"] for item in linked]:
        iam.call("POST", f"/organizations/{org}/identity-providers", NAME)
    for old in iam.call("GET", f"{path}/mappers"):
        iam.call("DELETE", f"{path}/mappers/{old['id']}")
    mapper = {
        "name": GROUP,
        "identityProviderAlias": NAME,
        "identityProviderMapper": "oidc-advanced-group-idp-mapper",
        "config": {
            "syncMode": "FORCE",
            "claims": json.dumps([{"key": "groups", "value": f"/{GROUP}"}]),
            "are.claim.values.regex": "false",
            "group": f"/{GROUP}",
            "groupType": "ORGANIZATION",
            "orgId": org,
        },
    }
    iam.call("POST", f"{path}/mappers", mapper)


def down() -> None:
    iam = Admin(REALM)
    for alias in (NAME, OTHER):
        iam.call("DELETE", f"/identity-provider/instances/{alias}", ok=(404,))
    remove_people(iam)
    if client := iam.find(f"/clients?clientId={NAME}", "clientId", NAME):
        iam.call("DELETE", f"/clients/{client['id']}")
    iam.raw("DELETE", f"/{NAME}")


def claims(token: str) -> dict[str, Any]:
    body = token.split(".")[1]
    decoded: dict[str, Any] = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
    return decoded


def _form(page: httpx.Response) -> tuple[str, dict[str, str]]:
    match = re.search(r'<form[^>]*action="([^"]+)"', page.text)
    if not match:
        text = " ".join(re.sub(r"<[^>]+>", " ", page.text).split())
        raise RuntimeError(f"sign-in stopped at {urlsplit(str(page.url)).path}: {text[-300:]}")
    fields = {}
    for tag in re.findall(r"<input[^>]*>", page.text):
        attrs = dict(re.findall(r'(\w+)="([^"]*)"', tag))
        if attrs.get("name") and attrs.get("type") not in ("submit", "checkbox"):
            fields[attrs["name"]] = unescape(attrs.get("value", ""))
    return urljoin(str(page.url), unescape(match[1])), fields


class Browser:
    """Signs in through the real pages and keeps its cookies, like a browser."""

    def __init__(self, person: str) -> None:
        self.person, self.http = person, httpx.Client(timeout=60)

    def sign_in(self, **extra: str) -> dict[str, Any]:
        verifier = secrets.token_urlsafe(48)
        digest = hashlib.sha256(verifier.encode()).digest()
        params = {
            "client_id": NAME,
            "redirect_uri": REDIRECT,
            "response_type": "code",
            "scope": "openid organization",
            "code_challenge": base64.urlsafe_b64encode(digest).rstrip(b"=").decode(),
            "code_challenge_method": "S256",
            **extra,
        }
        self.pages: list[str] = []
        page = self.http.get(f"{KC}/realms/{REALM}/protocol/openid-connect/auth", params=params)
        for _ in range(25):
            for cookie in self.http.cookies.jar:
                cookie.secure = False  # browsers send these to localhost, httpx does not
            if page.is_redirect:
                url = urljoin(str(page.url), page.headers["location"])
                if url.startswith(REDIRECT):
                    query = parse_qs(urlsplit(url).query)
                    if "code" not in query:
                        raise RuntimeError(f"sign-in refused: {query}")
                    return self.token(
                        grant_type="authorization_code",
                        redirect_uri=REDIRECT,
                        code=query["code"][0],
                        code_verifier=verifier,
                    )
                page = self.http.get(url)
                continue
            action, fields = _form(page)
            self.pages.append(urlsplit(str(page.url)).path)
            if "username" in fields or 'name="password"' in page.text:
                fields |= {"username": self.person, "password": PASSWORD}
            page = self.http.post(action, data=fields)
        raise RuntimeError(f"sign-in did not finish: {self.pages}")

    def token(self, **data: str) -> dict[str, Any]:
        url = f"{KC}/realms/{REALM}/protocol/openid-connect/token"
        reply = self.http.post(url, data={"client_id": NAME} | data).raise_for_status()
        tokens: dict[str, Any] = reply.json()
        return tokens


if __name__ == "__main__":
    down() if sys.argv[1:] == ["down"] else up()
