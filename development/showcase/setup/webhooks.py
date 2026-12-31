"""Webhooks of the workspace of examples.py, and a battle test of them against a receiver that misbehaves.

    development/showcase/run.sh webhooks.py delivery     signing, retries, timeouts, 410, redirects
    development/showcase/run.sh webhooks.py people       pause, resume, resend, replay, test, new secrets, a dead endpoint
    development/showcase/run.sh webhooks.py burst        sixty events at once, to a slow and a fast receiver
    development/showcase/run.sh webhooks.py crash        a worker is killed in the middle of a delivery (alone, please)
    development/showcase/run.sh webhooks.py rights       who may see, make and change them, and what no URL may be
    development/showcase/run.sh webhooks.py clean        the test's webhooks away
    development/showcase/run.sh webhooks.py fill         the webhooks the workspace keeps: Slack, ticket system, SIEM, pipelines

Every kind of event: webhook_events.py. The Slack channel is SHOWCASE_SLACK_WEBHOOK in development/showcase/.env.

Needs ../receiver in the sources' namespace, and a dev stack that may send to private addresses
(api.webhooks.targetPolicy: private-allowed). The first three may run side by side: each has its own kind of
event. Everything is sent by the real worker because something really
changed in the workspace. Only waiting is shortened: a retry due in ten hours is made due now in the database.
"""

from __future__ import annotations

import json
import subprocess
import sys
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import examples
from incidents import done, expect, say, until
from sc import ADMIN, SIDE, Api, ApiError, steps

ws = examples.ws
tenant = Api(ADMIN, None)
HOOKS = f"http://hooks.{SIDE}.svc:8080"
STACK = "classifyre-dev"
MARK = "test · "
EVENT = "workspace.settings_changed"


# ── the receiver, and the clock ─────────────────────────────────────────────
def receiver(method: str, path: str, body: str = "") -> Any:
    code = ("import sys,urllib.request as u;"
            f"print(u.urlopen(u.Request('http://127.0.0.1:8080/{path}',method='{method}',data=sys.stdin.buffer.read() or None)).read().decode())")
    out = subprocess.run(["kubectl", "-n", SIDE, "exec", "-i", "deploy/hooks", "--", "python", "-c", code],
                         input=body, text=True, check=True, capture_output=True).stdout
    return json.loads(out)


def control(sql: str) -> str:
    return subprocess.run(["kubectl", "-n", STACK, "exec", "-i", "deploy/classifyre-postgres", "--", "sh", "-c",
                           'psql -q -At -U "$POSTGRES_USER" -d classifyre_control -v ON_ERROR_STOP=1'],
                          input=sql, text=True, check=True, capture_output=True).stdout.strip()


def hurry(hook: str) -> None:
    """What waits for its next try is due now."""
    control(f"UPDATE iam_webhook_deliveries SET next_attempt_at = now() WHERE endpoint_id = '{hook}' AND status = 'pending'; NOTIFY classifyre_webhooks")


# ── webhooks ────────────────────────────────────────────────────────────────
def workspace_id(slug: str = ws.slug) -> str:
    return next(str(n["id"]) for n in tenant.get("namespaces") if n["slug"] == slug)


class Hook:
    def __init__(self, inbox: str, ask: str = "", events: list[str] | None = None, url: str | None = None, **more: Any) -> None:
        self.inbox = inbox
        made = tenant.post("tenant/webhooks", {"name": MARK + inbox, "url": url or f"{HOOKS}/{inbox}{ask}",
                                               "workspaceIds": [WS_ID], "eventTypes": events or [EVENT], **more})
        self.id, self.secret = made["id"], made["secret"]
        if not url:
            receiver("DELETE", inbox)
            receiver("PUT", f"{inbox}/secret", self.secret)

    def do(self, path: str, body: Any = None, method: str = "POST") -> Any:
        return tenant.call(method, f"tenant/webhooks/{self.id}{path}", {} if body is None and method == "POST" else body)

    def got(self) -> list[dict[str, Any]]:
        return list(receiver("GET", self.inbox))

    def log(self) -> list[dict[str, Any]]:
        return list(tenant.get(f"tenant/webhooks/{self.id}/deliveries?limit=200")["deliveries"])

    def tries(self, delivery: dict[str, Any]) -> list[dict[str, Any]]:
        return list(tenant.get(f"tenant/webhooks/{self.id}/deliveries/{delivery['id']}")["attemptLog"])

    def state(self) -> dict[str, Any]:
        return dict(tenant.get(f"tenant/webhooks/{self.id}"))

    def ended(self, count: int = 1, limit: float = 45) -> list[dict[str, Any]]:
        def look() -> list[dict[str, Any]] | None:
            log = self.log()
            return log if len(log) >= count and all(d["status"] not in ("pending", "sending") for d in log) else None
        return until(f"{count} ended deliveries of {self.inbox}", look, limit) or self.log()

    def tried(self, times: int, limit: float = 30) -> dict[str, Any]:
        def look() -> dict[str, Any] | None:
            log = self.log()
            return log[0] if log and log[0]["attempts"] >= times and log[0]["status"] != "sending" else None
        found = until(f"try {times} of {self.inbox}", look, limit)
        return dict(found or (self.log() or [{"status": "none", "attempts": 0, "lastError": None, "nextAttemptAt": None}])[0])


def something(times: int = 1) -> None:
    """Something changes for real, to what it was: the settings, a watch or a detector of the test."""
    if EVENT == "workspace.settings_changed":
        path, body, method = "instance-settings", {"timezone": ws.admin.get("instance-settings")["timezone"]}, "PUT"
    elif EVENT == "inquiry.updated":
        found = next((i for i in ws._items(ws.admin.get("inquiries")) if i["title"] == MARK + "watch"), None)
        found = found or ws.admin.post("inquiries", {"title": MARK + "watch", "matchers": {}})
        path, body, method = f"inquiries/{found['id']}", {"title": MARK + "watch"}, "PATCH"
    else:
        found = next(d for d in ws.admin.get("custom-detectors?includeInactive=true"))
        path, body, method = f"custom-detectors/{found['id']}", {"name": found["name"]}, "PATCH"
    for _ in range(times):
        ws.admin.call(method, path, body)


def seconds(stamp: str) -> float:
    from datetime import datetime
    return datetime.fromisoformat(stamp.replace("Z", "+00:00")).timestamp()


def refused(what: str, call: Callable[[], Any], *statuses: int) -> None:
    try:
        answer = call()
        expect(False, what, f"it was accepted: {str(answer)[:120]}")
    except ApiError as error:
        expect(error.status in statuses, what, error)


# ── the battle ──────────────────────────────────────────────────────────────
def delivery() -> None:
    names = {
        "good": "", "wrong-secret": "", "flaky": "?status=503&times=2", "down": "?status=500", "busy": "?retry_after=900",
        "far": "?retry_after=999999", "slow": "?sleep=20", "hangs-up": "?drop=1", "moved": "?redirect=1",
        "gone": "?status=410&times=1", "teapot": "?status=404", "big": "?big=1", "rotated": "", "other-events": "",
    }
    with ThreadPoolExecutor(6) as pool:
        h = dict(zip(names, pool.map(lambda n: Hook(n, names[n], ["cases.*"] if n == "other-events" else None), names), strict=True))
    lost = Hook("lost", url="http://no-such-host.classifyre-test.invalid/x")
    receiver("PUT", "wrong-secret/secret", "whsec_" + "A" * 43 + "=")
    old = h["rotated"].secret
    new = h["rotated"].do("/secret/rotate", {"graceHours": 1})
    say(f"{len(names) + 1} webhooks; now one change in the workspace")
    at = time.time()
    something()

    # Each looks at its own webhook only, so they run beside each other.
    def good() -> None:
        until("the first delivery", h["good"].got, 30)
        got = h["good"].got()
        if not expect(len(got) == 1, "one event, one delivery", len(got)):
            return
        head, body = got[0]["headers"], got[0]["body"]
        expect(got[0]["signed"], "an independent check of the signature accepts it")
        expect(head["webhook-id"] == body["id"], "webhook-id is the event's id")
        expect(head["content-type"].startswith("application/json") and head["user-agent"].startswith("Classifyre-Webhooks"), "headers", head)
        expect(set(body) == {"id", "type", "timestamp", "version", "workspace", "actor", "subject", "data"}, "the envelope of v1", list(body))
        expect(body["type"] == EVENT and body["workspace"]["slug"] == ws.slug, "it says what and where", body)
        expect(str(body["subject"]["url"]).startswith("http"), "the link is absolute", body["subject"])
        say(f"     it took {got[0]['at'] - at:.1f} s from the change to the receiver")
        expect(got[0]["at"] - at < 15, "within a few seconds", got[0]["at"] - at)

    def bad_signature() -> None:
        d = h["wrong-secret"].ended()[0]
        expect(d["status"] == "failed" and d["attempts"] == 1 and d["lastStatus"] == 401, "401: failed at once, no retry", d)

    def flaky() -> None:
        h["flaky"].tried(1)
        d = h["flaky"].tried(2)
        wait = seconds(d["nextAttemptAt"]) - time.time() if d["nextAttemptAt"] else 0
        expect(d["status"] == "pending" and 200 < wait < 365, "503 twice: the third try comes in five minutes", (d["status"], wait))
        hurry(h["flaky"].id)
        d = h["flaky"].ended()[0]
        expect(d["status"] == "succeeded" and d["attempts"] == 3, "then it arrives, on the third try", d)
        got = h["flaky"].got()
        expect(len({g["headers"]["webhook-id"] for g in got}) == 1 and all(g["signed"] for g in got), "every try has the same id and a good signature")
        expect(len({g["headers"]["webhook-timestamp"] for g in got}) == 3, "and is signed afresh")
        expect(len(h["flaky"].tries(d)) == 3, "the log has every try")
        expect(h["flaky"].state()["consecutiveFailures"] == 0, "a success clears the failures")

    def down() -> None:
        plan = [5, 300, 1800, 7200, 18000, 36000, 36000]
        for n, delay in enumerate(plan, 1):
            d = h["down"].tried(n)
            if n > 1:  # the second try comes too soon to look at the first wait
                wait = seconds(d["nextAttemptAt"]) - time.time()
                expect(delay * 0.79 - 15 < wait < delay * 1.21, f"after try {n} it waits about {delay} s", f"{wait:.0f}")
                hurry(h["down"].id)
        d = h["down"].ended()[0]
        expect(d["status"] == "gave_up" and d["attempts"] == 8, "after eight tries it gives up", d)
        expect(h["down"].state()["status"] == "active", "and stays active: five days, not one bad event")

    def busy() -> None:
        d = h["busy"].tried(1)
        wait = seconds(d["nextAttemptAt"]) - at
        expect(d["status"] == "pending" and 880 < wait < 930, "429 with Retry-After 900 is honoured", wait)
        wait = seconds(h["far"].tried(1)["nextAttemptAt"]) - at
        expect(35_900 < wait < 36_100, "a Retry-After of eleven days becomes ten hours", wait)

    def no_answer() -> None:
        d = h["slow"].tried(1, 40)
        tried = h["slow"].tries(d)[0]
        expect(d["lastStatus"] is None and 9_500 < tried["durationMs"] < 12_000 and tried["error"], "no answer within 10 s is a failure", (d["lastError"], tried["durationMs"]))
        d = h["hangs-up"].tried(1)
        expect(d["lastStatus"] is None and d["lastError"], "a closed connection is a failure", d["lastError"])
        d = lost.tried(1)
        expect(d["status"] == "pending" and "ENOTFOUND" in str(d["lastError"]), "an unknown host is tried again", d["lastError"])

    def moved() -> None:
        d = h["moved"].ended()[0]
        expect(d["status"] == "failed" and d["lastStatus"] == 302, "a redirect fails", d)
        expect(receiver("GET", "redirected") == [], "and is not followed")
        d = h["teapot"].ended()[0]
        expect(d["status"] == "failed" and d["attempts"] == 1, "404 fails without a retry", d)

    def big() -> None:
        d = h["big"].ended()[0]
        tried = h["big"].tries(d)[0]
        expect(d["status"] == "succeeded" and len(tried["responseBody"]) <= 4096, "an answer of 2 MB is cut to 4 KB", len(tried["responseBody"] or ""))
        expect("set-cookie" not in tried["responseHeaders"], "cookies never reach the log")
        expect(not any("signature" in k and "v1" in str(v) for k, v in tried["requestHeaders"].items()), "nor does the signature", tried["requestHeaders"])

    def gone() -> None:
        expect(until("410", lambda: h["gone"].state()["status"] == "disabled"), "410 Gone disables the webhook")
        say(f"     reason: {h['gone'].state()['disabledReason']}")

    def rotated() -> None:
        until("a delivery", h["rotated"].got)
        got = h["rotated"].got()[0]
        expect(got["signed"] and len(got["headers"]["webhook-signature"].split()) == 2, "during a rotation both secrets sign", got["headers"]["webhook-signature"])
        expect(new["secret"] != old and new["previousSecret"] == old, "the old secret is named until it ends")

    with ThreadPoolExecutor(5) as pool:
        for ran in [pool.submit(f) for f in (good, bad_signature, flaky, down, busy, no_answer, moved, big, gone, rotated)]:
            ran.result()
    expect(h["other-events"].log() == [], "a webhook for incidents hears nothing of settings")


def people() -> None:
    """What people do about it: pause, resume, fix, resend, replay, test, change the secret."""
    global EVENT
    EVENT = "inquiry.updated"
    asks = {"good": "", "gone": "?status=410&times=1", "paused": "", "wrong-secret": "", "down": "?status=500", "rotated": ""}
    with ThreadPoolExecutor(6) as pool:
        h = dict(zip(asks, pool.map(lambda n: Hook("p-" + n, asks[n]), asks), strict=True))
    receiver("PUT", "p-wrong-secret/secret", "whsec_" + "A" * 43 + "=")
    h["paused"].do("/pause")
    new_secret = h["rotated"].do("/secret/rotate", {"graceHours": 1})["secret"]
    something()
    until("the first event", h["good"].got)
    until("410", lambda: h["gone"].state()["status"] == "disabled")
    say("three more changes")
    something(3)
    until("four events for the good one", lambda: len(h["good"].got()) == 4)
    times = [g["body"]["timestamp"] for g in h["good"].got()]
    expect(times == sorted(times), "they arrive in the order they happened", times)
    expect(h["gone"].state()["status"] == "disabled" and len(h["gone"].log()) == 1, "a disabled webhook is kept nothing")
    refused("a test to a disabled webhook is refused", lambda: h["gone"].do("/test", {"eventType": EVENT}), 400)
    expect(len(h["paused"].log()) == 4 and h["paused"].got() == [], "a paused one keeps all four and sends none", len(h["paused"].log()))
    h["paused"].do("/resume")
    until("what was kept", lambda: len(h["paused"].got()) == 4)
    times = [g["body"]["timestamp"] for g in h["paused"].got()]
    expect(len(times) == 4 and times == sorted(times), "resumed, it gets them in order", times)

    log = h["wrong-secret"].ended(4)
    expect([d["status"] for d in log] == ["failed"] * 4, "four events never arrived at the one with the wrong secret")
    receiver("PUT", "p-wrong-secret/secret", h["wrong-secret"].secret)
    h["wrong-secret"].do(f"/deliveries/{log[0]['id']}/resend")
    until("the one resent", lambda: any(g["signed"] for g in h["wrong-secret"].got()))
    first = [g for g in h["wrong-secret"].got() if g["signed"]]
    expect(first and first[0]["body"]["id"] == log[0]["eventId"], "sent again, it is the same event with the same id")
    since = {"since": "2026-01-01T00:00:00Z"}
    expect(h["wrong-secret"].do("/replay", since)["queued"] == 3, "replay sends the three others, not the one that arrived")
    until("the replay", lambda: sum(bool(g["signed"]) for g in h["wrong-secret"].got()) == 4)
    ids = [g["body"]["id"] for g in h["wrong-secret"].got() if g["signed"]]
    expect(len(ids) == len(set(ids)) == 4, "each event arrived once", ids)
    expect(h["wrong-secret"].do("/replay", since)["queued"] == 0, "replaying again sends nothing")

    before = h["down"].state()["consecutiveFailures"]
    h["down"].do("/test", {"eventType": EVENT})
    test = until("the test", lambda: next((d for d in h["down"].log() if d["eventId"] is None and d["status"] == "failed"), None))
    expect(test and test["attempts"] == 1, "a test is tried once", test)
    expect(next(g["body"] for g in h["down"].got() if g["body"].get("test"))["test"] is True, 'and says "test": true')
    expect(h["down"].state()["consecutiveFailures"] - before <= 3, "and does not count against the webhook")

    receiver("PUT", "p-rotated/secret", new_secret)
    only = h["rotated"].do("/secret/rotate", {"graceHours": 0})["secret"]
    h["rotated"].do("/test", {"eventType": EVENT})
    until("a try with the newest secret", lambda: h["rotated"].got()[-1]["body"].get("test"))
    last = h["rotated"].got()[-1]
    expect(last["signed"] is False and len(last["headers"]["webhook-signature"].split()) == 1, "without grace the old secret ends at once")
    receiver("PUT", "p-rotated/secret", only)

    control(f"UPDATE iam_webhook_endpoints SET failing_since = now() - interval '5 days 1 hour' WHERE id = '{h['down'].id}'")
    something()
    expect(until("the end of a dead endpoint", lambda: h["down"].state()["status"] == "disabled"), "five days without a success disable it", h["down"].state()["status"])
    say(f"     reason: {h['down'].state()['disabledReason']}")
    waiting = [d for d in h["down"].log() if d["status"] == "pending"]
    expect(not waiting, "what waited gives up", len(waiting))
    h["down"].do("", {"url": f"{HOOKS}/p-down"}, "PATCH")
    up = h["down"].do("/resume")
    expect(up["status"] == "active" and up["consecutiveFailures"] == 0 and not up["disabledReason"], "enabled again, it starts from zero")



def burst() -> None:
    """Sixty changes at once; one receiver takes a second for each."""
    global EVENT
    EVENT = "detector.updated"
    slow, fast = Hook("crawls", "?sleep=1"), Hook("fast")
    at = time.time()
    with ThreadPoolExecutor(6) as pool:
        list(pool.map(lambda _: something(10), range(6)))
    until("all 60", lambda: len(fast.got()) >= 60, 60)
    say(f"     the fast one had all after {time.time() - at:.0f} s")
    lag = len(slow.got())
    got = fast.got()
    expect(len(got) == 60 and len({g["body"]["id"] for g in got}) == 60, "the fast one has all 60, each once", len(got))
    expect(lag < 60, "the slow one is still at it and held nobody up", lag)
    until("the slow one", lambda: len(slow.got()) >= 60, 90)
    got = slow.got()
    expect(len(got) == 60 and max(g["beside"] for g in got) == 1, "it got all 60 too, one at a time", (len(got), max(g["beside"] for g in got)))
    slow.do("/pause")
    something(2)
    until("two waiting", lambda: slow.state()["health"]["pending"] == 2)
    slow.do("", method="DELETE")
    left = control(f"SELECT status, last_error, count(*) FROM iam_webhook_deliveries WHERE endpoint_id = '{slow.id}' AND status <> 'succeeded' GROUP BY 1, 2")
    expect(left == "gave_up|The webhook was deleted.|2", "deleted, what waited is dropped", left)
    expect(control(f"SELECT secret_enc = '' FROM iam_webhook_endpoints WHERE id = '{slow.id}'") == "t", "and its secret is gone")


def crash() -> None:
    """The worker dies while the receiver is still thinking: the event must not be lost."""
    hook = Hook("crash", "?sleep=6")
    something()
    until("a delivery under way", hook.got)
    subprocess.run(["kubectl", "-n", STACK, "delete", "pod", "-l", "app.kubernetes.io/component=worker", "--grace-period=0", "--force"],
                   check=True, capture_output=True)
    say("     the worker is gone")
    d = hook.ended(limit=300)[0]
    expect(d["status"] == "succeeded", "after a crash it is sent again and arrives", d)
    got = hook.got()
    expect(len({g["body"]["id"] for g in got}) == 1, "the same id, so the receiver can tell", len(got))
    say(f"     {len(got)} tries reached the receiver, {got[-1]['at'] - got[0]['at']:.0f} s apart")


def rights() -> None:
    """Who may do what (docs: Webhooks), and which targets nobody may have."""
    hook = Hook("rights")
    body = {"name": MARK + "refused", "url": f"{HOOKS}/refused", "workspaceIds": [WS_ID], "eventTypes": [EVENT]}
    ana, manager = Api("ana.petrovic", None), Api("jakob.lindner", None)
    refused("an analyst cannot make one", lambda: ana.post("tenant/webhooks", body), 403)
    refused("or see one", lambda: ana.get(f"tenant/webhooks/{hook.id}"), 403, 404)
    expect(all(w["name"] != MARK + "rights" for w in ana.get("tenant/webhooks")), "or find it in the list")
    made = manager.post("tenant/webhooks", {**body, "name": MARK + "by the workspace admin"})
    expect(made["secret"], "a workspace admin makes one for their workspace")
    refused("but not for every workspace", lambda: manager.post("tenant/webhooks", {**body, "workspaceIds": None}), 403)
    everywhere = tenant.post("tenant/webhooks", {**body, "name": MARK + "every workspace", "workspaceIds": None, "enabled": False})
    seen = manager.get(f"tenant/webhooks/{everywhere['id']}")
    expect(seen["canManage"] is False and seen["url"] == f"{HOOKS}/…", "they see that it exists, not its address", seen["url"])
    for path in ("/secret/reveal", "/pause", "/test", "/replay"):
        refused(f"and cannot {path[1:]} it", lambda path=path: manager.post(f"tenant/webhooks/{everywhere['id']}{path}", {"since": "2026-12-01"}), 403)
    import httpx
    from sc import API
    expect(httpx.get(f"{API}/tenant/webhooks", timeout=30).status_code in (401, 403, 404), "nobody without a sign-in")
    for url, why in {
        "http://169.254.169.254/latest/meta-data": "cloud metadata", "http://[fd00:ec2::254]/": "cloud metadata over IPv6",
        "http://user:secret@example.com/": "a password in the address", "ftp://example.com/": "another protocol",
        "file:///etc/passwd": "a file", "not a url": "nonsense", "": "nothing", "https://example.com/" + "x" * 2050: "2,070 characters",
        "http://[::ffff:169.254.169.254]/": "metadata, disguised as IPv6", "http://0xa9fea9fe/": "metadata, in hexadecimal",
    }.items():
        refused(f"refused: {why}", lambda url=url: tenant.post("tenant/webhooks", {**body, "url": url}), 400)
    for change, why in {"no name": {"name": " "}, "no events": {"eventTypes": []}, "an unknown event": {"eventTypes": ["scan.exploded"]},
                        "an unknown category": {"eventTypes": ["everything.*"]}, "no workspace": {"workspaceIds": []},
                        "a workspace that is not there": {"workspaceIds": ["00000000-0000-0000-0000-000000000000"]},
                        "an unknown kind": {"kind": "pager"}}.items():
        refused(f"refused: {change}", lambda why=why: tenant.post("tenant/webhooks", {**body, **why}), 400)
    told = json.dumps(tenant.get("tenant/webhooks"))
    expect(hook.secret not in told, "no list holds a secret")


# ── the webhooks the workspace keeps ─────────────────────────────────────────
# The incident, not its symptoms: one broken table changes the health of a dozen Data Products.
ALERTS = ["case.created", "case.closed", "case.reopened", "case.escalated", "agent.review_requested"]
NEWS = ["data_product.version_published", "data_product.metrics_published", "data_product.main_version_changed", "data_product.deprecated",
        "data_product.retired"]
ASKED = ["access_request.created", "access_request.approved", "access_request.denied", "access_request.withdrawn", "data_product.access_requested", "data_product.access_granted", "data_product.proposed"]
KEPT: list[tuple[str, str, str, list[str], dict[str, Any]]] = [
    ("Data incidents", "Everyone on call sees what broke and what works again.", "slack", ALERTS, {}),
    ("Data Product news", "New versions, new metrics, and what goes away, for everybody who builds on them.", "slack", NEWS, {}),
    ("Zugriffsanfragen", "Wer Daten braucht und wer darüber entscheidet, für die Dateneigentümer in Wien.", "slack", ASKED, {"language": "de"}),
    ("Ticket system", "Opens a ticket for every incident and closes it when the data is right again.", "tickets",
     ["cases.*"], {}),
    ("Security log", "Every read, grant and SQL connection, for the security team's own log.", "security-log",
     ["reads.*", "access.*", "governance.role_assigned", "governance.rows_changed", "workspace.*"], {}),
    ("Pipelines", "Starts the reports once the data they need is new.", "pipelines", ["scan.completed", "data_product.version_published"], {}),
]


def slack_url() -> str:
    from sc import KIT
    line = next((row for row in (KIT / ".env").read_text().splitlines() if row.startswith("SHOWCASE_SLACK_WEBHOOK=")), "")
    return line.partition("=")[2].strip() or sys.exit("SHOWCASE_SLACK_WEBHOOK is empty")


def fill() -> None:
    """Made by those who would: Jakob runs the platform, Helena answers for governance."""
    have = {h["name"]: h["id"] for h in tenant.get("tenant/webhooks")}
    for name, text, where, events, settings in KEPT:
        body: dict[str, Any] = {"name": name, "description": text, "workspaceIds": [WS_ID], "eventTypes": events}
        if name in have:
            tenant.call("PATCH", f"tenant/webhooks/{have[name]}", body)
            continue
        made = Api("jakob.lindner", None).post("tenant/webhooks", {
            **body, **({"kind": "slack", "credentials": {"webhookUrl": slack_url()}, "settings": settings} if where == "slack"
                       else {"url": f"{HOOKS}/{where}"})})
        if made["secret"]:
            receiver("DELETE", where)
            receiver("PUT", f"{where}/secret", made["secret"])
        say(f"made {name}")


def clean() -> None:
    for hook in tenant.get("tenant/webhooks"):
        if hook["name"].startswith(MARK):
            tenant.call("DELETE", f"tenant/webhooks/{hook['id']}")
    for watch in ws._items(ws.admin.get("inquiries")):
        if watch["title"].startswith(MARK):
            ws.admin.call("DELETE", f"inquiries/{watch['id']}")


WS_ID = workspace_id()

if __name__ == "__main__":
    try:
        steps(globals(), ["delivery"])
    finally:
        done()
    from incidents import RESULTS
    sys.exit(any(not good for good, _ in RESULTS))
