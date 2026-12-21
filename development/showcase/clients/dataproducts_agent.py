"""An AI agent that answers business questions from the Data Products workspace
over MCP, with one person's rights: an open-weights model (DeepInfra, OpenAI-
compatible API) is given Classifyre's MCP tools and decides itself which to call.

    development/showcase/run.sh ../clients/dataproducts_agent.py [person] ["question"]

The key: SHOWCASE_AI_KEY (+ SHOWCASE_AI_MODEL, SHOWCASE_AI_URL), or locally the
repository's .env (DEEPINFRA_KEY, MODEL). Nothing the model sees leaves the masks:
it reads what the person reads, through the same tools any MCP client gets.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "setup"))
from dataproducts import ai_key  # noqa: E402
from sc import Assistant  # noqa: E402

WORKSPACE = "data-products"
QUESTIONS = [
    "Which customer segment brings the most net revenue per customer, and how satisfied are those customers? "
    "Use a certified Data Product, name it and its owner, and say whether any figure is masked.",
    "I want to build a dashboard on weekly category sales. Which Data Product should I use, and can I rely on it "
    "today? If not, tell me why and what to use instead.",
]
MAX_TURNS = 12


def openai_tools(mcp: Assistant) -> list[dict[str, Any]]:
    """MCP tool definitions as OpenAI function tools; the workspace is filled in by us."""
    tools = []
    for tool in mcp._send("tools/list", {})["result"]["tools"]:
        schema = json.loads(json.dumps(tool.get("inputSchema") or {"type": "object", "properties": {}}))
        schema.get("properties", {}).pop("workspace", None)
        if "required" in schema:
            schema["required"] = [r for r in schema["required"] if r != "workspace"]
        tools.append({"type": "function", "function": {
            "name": tool["name"], "description": (tool.get("description") or "")[:1000], "parameters": schema}})
    return tools


def ask(mcp: Assistant, question: str, person: str) -> str:
    key, model, url = ai_key()
    tools = openai_tools(mcp)
    messages: list[dict[str, Any]] = [
        {"role": "system", "content":
            f"You answer for {person} at Bergfeld Outdoor from the Classifyre workspace '{WORKSPACE}'. "
            "Use the tools; prefer Data Products (SQL address products.<slug>.<port>) over raw tables. "
            "Check a product's health, certification and lifecycle before relying on it. Be brief and exact."},
        {"role": "user", "content": question},
    ]
    for _ in range(MAX_TURNS):
        reply = httpx.post(f"{url}/chat/completions", timeout=240, headers={"Authorization": f"Bearer {key}"},
                           json={"model": model, "messages": messages, "tools": tools, "temperature": 0.1})
        reply.raise_for_status()
        message = reply.json()["choices"][0]["message"]
        messages.append({k: v for k, v in message.items() if k in ("role", "content", "tool_calls")})
        calls = message.get("tool_calls") or []
        if not calls:
            return str(message.get("content") or "")
        for call in calls:
            name = call["function"]["name"]
            arguments = json.loads(call["function"].get("arguments") or "{}")
            failed, answer = mcp.try_(name, **arguments)
            shown = json.dumps(answer, default=str)
            print(f"  → {name}({json.dumps(arguments)[:160]}){' REFUSED' if failed else ''}: {shown[:160]}…")
            messages.append({"role": "tool", "tool_call_id": call["id"], "content": shown[:12000]})
    return "(no answer within the turn limit)"


def main() -> None:
    person = sys.argv[1] if len(sys.argv) > 1 else "ana.petrovic"
    questions = sys.argv[2:] or QUESTIONS
    mcp = Assistant(person, "AI agent (showcase client)", WORKSPACE)
    try:
        for question in questions:
            print(f"\n── {person} asks: {question}")
            print("\n" + ask(mcp, question, person))
    finally:
        mcp.forget()


if __name__ == "__main__":
    main()
