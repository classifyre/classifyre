"""LATEST sampling picks the recency column a table actually has.

Before, only seven exact names (updated_at, created_at, ts, …) were tried, so a
table with `opened_at` or Salesforce-style `LastModifiedDate` silently fell back
to random rows and the newest data could be missed.
"""

from __future__ import annotations

import pytest

from src.sources.tabular_base import pick_latest_order_column


@pytest.mark.parametrize(
    ("columns", "expected"),
    [
        (["id", "created_at", "updated_at"], "updated_at"),
        (["id", "name", "created_at"], "created_at"),
        (["TICKET_ID", "UPDATED_AT"], "UPDATED_AT"),
        (["Id", "CreatedDate", "LastModifiedDate"], "LastModifiedDate"),
        (["id", "createdAt", "body"], "createdAt"),
        (["ticket_id", "customer_id", "opened_at", "subject", "body"], "opened_at"),
        (["order_id", "ordered_at", "status"], "ordered_at"),
        (["event_id", "event_time", "payload"], "event_time"),
        (["id", "load_timestamp"], "load_timestamp"),
        (["id", "opened_at", "modified_on_date"], "modified_on_date"),
    ],
)
def test_picks_recency_column(columns: list[str], expected: str) -> None:
    assert pick_latest_order_column(columns) == expected


def test_configured_column_wins_and_is_case_insensitive() -> None:
    assert (
        pick_latest_order_column(["id", "Shipped_At", "created_at"], "shipped_at") == "Shipped_At"
    )


def test_configured_column_missing_falls_back_to_detection() -> None:
    assert pick_latest_order_column(["id", "created_at"], "nope") == "created_at"


@pytest.mark.parametrize(
    "columns",
    [
        ["customer_id", "first_name", "email"],
        ["id", "birth_date", "name"],
        ["id", "expiry_date", "valid_to_date"],
        ["region", "station", "description"],
    ],
)
def test_no_recency_column_means_none(columns: list[str]) -> None:
    assert pick_latest_order_column(columns) is None
