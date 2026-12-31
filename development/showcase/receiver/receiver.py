"""A receiver for custom webhooks, the way a customer's own system would be one: it checks every signature
itself, by the Standard Webhooks specification and with the standard library only (not the library Classifyre
signs with), and misbehaves on request.

    POST /<inbox>                       200, kept
    POST /<inbox>?status=503            that answer, always
    POST /<inbox>?status=503&times=2    twice, then 200
    POST /<inbox>?retry_after=900       429 with Retry-After
    POST /<inbox>?sleep=20              answers after so many seconds
    POST /<inbox>?drop=1                closes the connection without an answer
    POST /<inbox>?redirect=1            302 to /redirected
    POST /<inbox>?big=1                 200 with 2 MB and a NUL byte
    PUT  /<inbox>/secret                the signing secret; from then on a bad signature gets 401
    GET  /<inbox>                       what arrived; DELETE forgets it
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

LOCK = threading.Lock()
INBOX: dict[str, list[dict]] = {}
SECRETS: dict[str, str] = {}
SEEN: dict[str, int] = {}
BUSY: dict[str, int] = {}


def signed(secret: str, headers: dict[str, str], body: bytes) -> bool:
    key = base64.b64decode(secret.removeprefix("whsec_"))
    content = f"{headers.get('webhook-id')}.{headers.get('webhook-timestamp')}.".encode() + body
    want = "v1," + base64.b64encode(hmac.new(key, content, hashlib.sha256).digest()).decode()
    fresh = abs(time.time() - int(headers.get("webhook-timestamp") or 0)) < 300
    return fresh and any(hmac.compare_digest(want, got) for got in headers.get("webhook-signature", "").split())


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *_: object) -> None: ...

    def answer(self, status: int, body: bytes = b"{}", **headers: str) -> None:
        self.send_response(status)
        for name, value in {"Content-Type": "application/json", "Content-Length": str(len(body)), **headers}.items():
            self.send_header(name.replace("_", "-"), value)
        self.end_headers()
        self.wfile.write(body)

    def body(self) -> bytes:
        return self.rfile.read(int(self.headers.get("Content-Length") or 0))

    def where(self) -> tuple[str, dict[str, str]]:
        url = urlsplit(self.path)
        return url.path.strip("/"), {k: v[0] for k, v in parse_qs(url.query).items()}

    def do_GET(self) -> None:
        with LOCK:
            self.answer(200, json.dumps(INBOX.get(self.where()[0], [])).encode())

    def do_DELETE(self) -> None:
        name, _ = self.where()
        self.body()
        with LOCK:
            for store in (INBOX, SECRETS, SEEN):
                store.pop(name, None)
        self.answer(200)

    def do_PUT(self) -> None:
        name, _ = self.where()
        with LOCK:
            SECRETS[name.removesuffix("/secret")] = self.body().decode().strip()
        self.answer(200)

    def do_POST(self) -> None:
        name, ask = self.where()
        raw = self.body()
        headers = {k.lower(): v for k, v in self.headers.items()}
        with LOCK:
            SEEN[name] = SEEN.get(name, 0) + 1
            BUSY[name] = BUSY.get(name, 0) + 1
            turn, beside, secret = SEEN[name], BUSY[name], SECRETS.get(name)
        good = None if secret is None else signed(secret, headers, raw)
        status = int(ask.get("status", 200))
        if "retry_after" in ask:
            status = 429
        if "times" in ask and turn > int(ask["times"]):
            status = 200
        if good is False:
            status = 401
        with LOCK:
            INBOX.setdefault(name, []).append({
                "at": time.time(), "headers": headers, "raw": raw.decode("utf-8", "replace"), "body": json.loads(raw or b"null"),
                "signed": good, "answered": None if "drop" in ask else status, "beside": beside})
        try:
            if "sleep" in ask:
                time.sleep(float(ask["sleep"]))
            if "drop" in ask:
                self.close_connection = True
                return
            if "redirect" in ask:
                self.answer(302, Location="/redirected")
            elif "big" in ask:
                self.answer(200, b"\x00" + b"x" * 2_000_000, Set_Cookie="session=never-log-me")
            elif "retry_after" in ask:
                self.answer(429, b'{"error":"slow down"}', Retry_After=ask["retry_after"])
            else:
                self.answer(status, json.dumps({"received": headers.get("webhook-id"), "signature": good}).encode())
        except (BrokenPipeError, ConnectionResetError):
            pass
        finally:
            with LOCK:
                BUSY[name] -= 1


ThreadingHTTPServer(("", 8080), Handler).serve_forever()
