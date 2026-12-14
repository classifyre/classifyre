"""Tokens whose detect-secrets pattern groups the prefix are reported whole."""

from __future__ import annotations

import asyncio

import pytest

# No importorskip("detect_secrets"): an import at collection would keep the package
# loaded while another test's on-demand `uv sync` removes its files, and every
# secrets test after that would find no plugins.
from src.detectors.secrets.detector import SecretsDetector

# Put together here, so no scanner takes this file for a leak.
BODY = "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8"
OTHER = "Z9y8X7w6V5u4T3s2R1q0P9o8N7m6L5k4J3i2"


def _values(text: str, secret_type: str) -> list[str]:
    findings = asyncio.run(SecretsDetector().detect(text))
    return [f.matched_content for f in findings if f.finding_type == secret_type]


def test_each_github_token_is_its_own_value() -> None:
    first, second = "ghp_" + BODY, "ghs_" + OTHER
    assert _values(f"old {first}, new {second}", "GitHub Token") == [first, second]


@pytest.mark.parametrize("prefix", ["glpat-", "glcbt-", "glcbt-4f_"])
def test_gitlab_tokens_are_whole(prefix: str) -> None:
    token = prefix + BODY[:20]
    assert _values(f"token = {token}", "GitLab Token") == [token]


def test_the_position_covers_the_whole_token() -> None:
    token = "ghp_" + BODY
    (finding,) = [
        f
        for f in asyncio.run(SecretsDetector().detect(f"export T={token}"))
        if f.finding_type == "GitHub Token"
    ]
    assert finding.location is not None
    assert (finding.location.start, finding.location.end) == (9, 9 + len(token))
