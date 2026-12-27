"""The chat of the Metrics tab, live, with a scripted stand-in for the model.

    uv run --with playwright --with httpx --with pyarrow python development/metrics-lab/chat_check.py

No language model is called: a tiny server on this machine answers as one, and
gets the calculation wrong first, so the check before showing is seen too.
Everything else is real: the API, the numbers, the draft, the page. The provider
it adds to the lab workspace is removed again at the end.
"""

from __future__ import annotations

import json
import re
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

import ui_check as ui
from api_check import Product
from lab import SIGNE, SLUG
from playwright.sync_api import Page, expect, sync_playwright
from sc import Api

PORT = 8899
heard: list[str] = []


def metric(column: str) -> dict[str, Any]:
    return {"type": "set_product_metrics", "metrics": [{
        "name": "largest_line", "label": "Largest line", "table": "order_lines", "aggregation": "max", "column": column,
        "description": "The highest net amount of one order line.", "unit": "EUR", "format": "currency"}]}


def turn(messages: list[dict[str, Any]]) -> dict[str, Any]:
    said = [m["content"] if isinstance(m["content"], str) else json.dumps(m["content"]) for m in messages]
    last = said[-1]
    heard.append(last)
    if "Tool results:" in last:
        rows = re.findall(r'region\\*":\\*"(\w+)', last)
        return {"reply": f"Net revenue for {len(rows)} regions, from the metric Net revenue.", "toolCalls": [], "uiActions": []}
    if "worked out before showing" in last:
        return {"reply": "This is the largest single line, before returns.", "toolCalls": [], "uiActions": [metric("net_amount")]}
    if last.rfind("revenue by region?") > last.rfind("largest order line"):
        return {"toolCalls": [{"tool": "query_metrics", "input": {
            "dataProductId": "shop_numbers", "metrics": ["order_lines.net_revenue"],
            "groupBy": [{"column": "customers.region"}]}}]}
    return {"reply": "This is the largest line.", "toolCalls": [], "uiActions": [metric("nett")]}


class Model(BaseHTTPRequestHandler):
    def do_POST(self) -> None:
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        answer = json.dumps({
            "id": "x", "object": "chat.completion", "created": 0, "model": "stand-in",
            "choices": [{"index": 0, "finish_reason": "stop",
                         "message": {"role": "assistant", "content": json.dumps(turn(body["messages"]))}}],
            "usage": {"prompt_tokens": 1, "completion_tokens": 1, "total_tokens": 2}}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(answer)))
        self.end_headers()
        self.wfile.write(answer)

    def log_message(self, *_: Any) -> None:
        pass


def ask(page: Page, text: str) -> None:
    page.get_by_test_id("assistant-input").fill(text)
    page.get_by_test_id("assistant-input").press("Enter")
    page.get_by_test_id("assistant-working").wait_for(state="hidden", timeout=60_000)


def walk(page: Page) -> None:
    ui.open_product(page, "Shop numbers")
    page.get_by_test_id("embedded-assistant-launcher").click()
    page.wait_for_timeout(600)
    ui.shot(page, "chat-greeting")
    ask(page, "What is the net revenue by region?")
    said = page.get_by_test_id("assistant-message").last.inner_text()
    print("  ", said.replace("\n", " | ")[:200])
    assert re.search(r"for [1-9]\d* regions", said), next((t for t in heard if "Tool results:" in t), "")[:900]
    ask(page, "Add the largest order line")
    proposal = page.get_by_test_id("assistant-proposal").last
    expect(proposal).to_contain_text("MAX(net_amount)")
    expect(proposal).to_contain_text("= €")
    expect(page.get_by_test_id("metric-row-largest_line")).to_have_count(0)
    ui.shot(page, "chat-proposal")
    assert any("worked out before showing" in text and "nett" in text for text in heard), "the wrong one was shown"
    proposal.get_by_test_id("assistant-proposal-apply").click()
    expect(page.get_by_test_id("metric-row-largest_line")).to_be_visible()
    ui.shot(page, "chat-applied")
    proposal.get_by_test_id("assistant-proposal-undo").click()
    expect(page.get_by_test_id("metric-row-largest_line")).to_have_count(0)
    page.get_by_test_id("embedded-assistant-close").click()

    page.get_by_test_id("metrics-add").click()
    editor = page.get_by_test_id("metric-editor")
    editor.get_by_test_id("embedded-assistant-launcher").click()
    page.wait_for_timeout(700)
    ask(page, "Fill in the largest order line")
    ui.shot(page, "chat-drawer")
    page.get_by_test_id("assistant-proposal").last.get_by_test_id("assistant-proposal-apply").click()
    expect(editor.get_by_test_id("metric-label")).to_have_value("Largest line")
    ui.shot(page, "chat-drawer-filled")
    page.get_by_test_id("assistant-input").press("Escape")
    expect(editor).to_be_visible()

    page.set_viewport_size({"width": 390, "height": 844})
    editor.get_by_test_id("embedded-assistant-launcher").click()
    page.wait_for_timeout(600)
    ui.shot(page, "chat-phone")


def main() -> int:
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Model)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    admin = Api(SIGNE, SLUG)
    before = admin.get("instance-settings").get("aiProviderConfigId")
    made = admin.post("ai-provider-configs", {
        "name": "Scripted stand-in", "provider": "OPENAI_COMPATIBLE", "model": "stand-in", "apiKey": "none",
        "baseUrl": f"http://host.docker.internal:{PORT}/v1"})
    product = Product("shop_numbers")
    draft = product.draft()
    try:
        admin.call("PUT", "instance-settings", {"aiProviderConfigId": made["id"]})
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=ui.BROWSER)
            context = browser.new_context(viewport={"width": 1440, "height": 1000})
            page = ui.session(context, ui.TILO)
            try:
                walk(page)
            except Exception as error:  # noqa: BLE001 - the picture says why
                ui.problems.append(str(error)[:600])
                ui.shot(page, "chat-failed")
            browser.close()
    finally:
        admin.call("PUT", "instance-settings", {"aiProviderConfigId": before})
        admin.call("DELETE", f"ai-provider-configs/{made['id']}")
        now = product.draft()
        if draft["hasDraft"]:
            product.save(draft["semantics"])
        elif now["hasDraft"]:
            product.owner.call("DELETE", f"data-products/{product.id}/semantics/draft?draftVersion={now['draftVersion']}")
        server.shutdown()
    for problem in ui.problems:
        print("  !", problem)
    print("all ok" if not ui.problems else f"{len(ui.problems)} problems")
    return 1 if ui.problems else 0


if __name__ == "__main__":
    sys.exit(main())
