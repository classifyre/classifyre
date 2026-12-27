"""What a real AI agent does with a plain question: which tools it takes, and what it says.

    ./run.sh agent_ask.py [person] "What is the net revenue by region?"

Runs `claude -p` with nothing but the lab's MCP tools and a token of that
person, which is deleted again at the end.
"""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path

import lab
from sc import API, Assistant

SAY = ("You answer questions of a business user about the data of the Classifyre workspace `metrics-lab`. "
       "Use the tools of the MCP server `classifyre`. Answer in at most five sentences.")


def ask(who: str, question: str, allow: tuple[str, ...] = ()) -> tuple[list[tuple[str, dict[str, object]]], str]:
    made = Assistant(who, "metrics-lab agent question", lab.SLUG)
    try:
        with tempfile.TemporaryDirectory() as home:
            config = Path(home) / "mcp.json"
            config.touch(0o600)
            config.write_text(json.dumps({"mcpServers": {"classifyre": {
                "type": "http", "url": f"{API}/mcp", "headers": {"Authorization": f"Bearer {made._token}"}}}}))
            done = subprocess.run(
                ["claude", "-p", question, "--mcp-config", str(config), "--strict-mcp-config", "--tools", "ToolSearch",
                 "--allowedTools", "ToolSearch", *(f"mcp__classifyre__{t}" for t in (
                     "list_metrics", "query_metrics", "query_data", "list_queryable_tables", "list_data_products",
                     "get_data_product", *allow)),
                 "--append-system-prompt", SAY, "--output-format", "stream-json", "--verbose", "--max-turns", "20"],
                cwd=home, capture_output=True, text=True, timeout=400)
    finally:
        made.forget()
    calls, said = [], done.stderr[-400:]
    for line in done.stdout.splitlines():
        event = json.loads(line)
        for part in (event.get("message") or {}).get("content") or []:
            if isinstance(part, dict) and part.get("type") == "tool_use":
                calls.append((part["name"].removeprefix("mcp__classifyre__"), part["input"]))
        if event.get("type") == "result":
            said = event.get("result") or str(event)[:600]
    return calls, said


if __name__ == "__main__":
    *person, question = sys.argv[1:]
    calls, said = ask(getattr(lab, person[0]) if person else lab.COLM, question)
    for name, given in calls:
        print("→", name, json.dumps(given)[:300])
    print("\n" + said)
