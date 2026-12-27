"""The mask check: the right number, or a refusal that says why (rule R2).

Masks change the values a query sees. Most changes make a metric wrong
without an error: with a redacted key a total of 970,000 came out as 170.
So before anything is compiled, every column a question uses is looked up in
the table of docs/prd/semantic_layer/02 §3. What is not in it is refused.
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any

from ..masks import ColumnMask
from .model import Column, Link, MetricError, Model, Role, Table, Use


@dataclass(frozen=True)
class Access:
    """How the person reads one table, from the job's own request."""

    masks: dict[str, ColumnMask]
    #: The columns the view will have, masked or not; None: all.
    known: frozenset[str] | None
    row_filtered: bool

    @classmethod
    def of(cls, entry: dict[str, Any]) -> Access:
        known = entry.get("knownColumns")
        # What a port's own inputs masked already is not masked a second time,
        # so it is missing from ``columns``. The values are masked all the same.
        masks = {m.column.lower(): m for m in ColumnMask.parse(entry.get("arrivesMasked"))}
        for mask in ColumnMask.parse(entry.get("columns")):
            before = masks.get(mask.column.lower())
            # A hash of something already spoiled does not repair it.
            if before is None or before.mask == "hash" or mask.action == "hide":
                masks[mask.column.lower()] = mask
        return cls(
            masks=masks,
            known=(
                frozenset(str(c).lower() for c in known if isinstance(c, str))
                if isinstance(known, list)
                else None
            ),
            row_filtered=entry.get("rows") is not None,
        )

    def of_column(self, column: str) -> str:
        """``clear``, ``hidden`` or the kind of the mask."""
        name = column.lower()
        mask = self.masks.get(name)
        if mask is not None:
            return "hidden" if mask.action == "hide" else mask.mask
        return "clear" if self.known is None or name in self.known else "hidden"


def access_of(model: Model, tables: list[dict[str, Any]]) -> dict[str, Access]:
    """Table name → how it is read; tables the person may not read are absent."""
    entries = {
        tuple(str(e.get(part) or "").lower() for part in ("source", "schema", "table")): e
        for e in tables
    }
    out: dict[str, Access] = {}
    for table in model.tables.values():
        entry = entries.get(tuple(part.lower() for part in table.sql_name))
        if entry is not None:
            out[table.name] = Access.of(entry)
    return out


def is_text(column: Column) -> bool:
    """Whether equal and different values may change places when hashed: text
    is lower-cased and trimmed first, and 0.0 and -0.0 are equal but written
    differently. A type nobody knows is treated the same way."""
    return column.family in ("other", "float")


def _hash_keeps(table: Table, column: Column) -> bool:
    """Different values stay different when hashed."""
    alone = [c.lower() for c in table.key] == [column.name.lower()]
    return not is_text(column) or (alone and table.key_hash_safe)


def _allowed(role: Role, state: str, table: Table, column: Column) -> bool:
    """One cell of the table in 02 §3, for a column on its own."""
    if state == "clear":
        return True
    if state != "hash":
        return False
    if role == "key":
        return table.key_hash_safe or not is_text(column)
    if role == "counted":
        return True
    if role in ("distinct", "group"):
        return _hash_keeps(table, column)
    return False


_REFUSALS: dict[Role, tuple[str, str]] = {
    "amount": ("metric_masked", "{label} needs amounts you can only see masked."),
    "counted": ("metric_masked", "{label} counts values you can only see masked."),
    "distinct": ("metric_masked", "{label} counts values you can only see masked."),
    "condition": ("metric_masked", "{label} depends on values you can only see masked."),
    "filter": ("metric_filter_masked", "{column} is masked for you, so it cannot be a filter."),
    "group": ("metric_group_masked", "{column} is masked for you, so nothing can be split by it."),
}


def check(
    model: Model,
    access: dict[str, Access],
    uses: Iterable[Use],
    tables: Iterable[Table],
    links: Iterable[Link],
) -> None:
    """Refuse a question whose number the person's masks could change.

    ``tables`` are all tables the compiled SQL will read, ``links`` the ways
    between them it will take.
    """
    read = list(tables)
    for table in read:
        if table.name not in access:
            raise MetricError(
                "metric_no_access",
                f"You cannot read {table.name}.",
                table=table.name,
            )
    # Hidden columns first: nothing may be said about them.
    listed = list(uses)
    for use in listed:
        if access[use.table].of_column(use.column) == "hidden":
            raise _hidden(model, use)
    for use in listed:
        table = model.table(use.table)
        column = table.column(use.column)
        state = access[table.name].of_column(use.column)
        if column is None or not _allowed(use.role, state, table, column):
            code, text = _REFUSALS[use.role]
            label = model.metric(use.metric).label if use.metric else ""
            shown = f"{table.name}.{use.column}"
            raise MetricError(
                code,
                text.format(label=label, column=shown),
                **({"metric": use.metric, "label": label} if use.metric else {"column": shown}),
            )
    for table in read:
        _check_key(table, access[table.name])
    for link in links:
        _check_link(model, access, link)


def _hidden(model: Model, use: Use) -> MetricError:
    if use.metric is None:
        # The caller wrote the name; it is answered like one that is not there.
        name = f"{use.table}.{use.column}"
        return MetricError(
            "metric_not_found", f"There is no metric or column called {name}.", name=name
        )
    label = model.metric(use.metric).label
    return MetricError(
        "metric_hidden_column",
        f"{label} uses a column you may not read.",
        metric=use.metric,
        label=label,
    )


def _check_key(table: Table, access: Access) -> None:
    if not table.key:
        raise MetricError(
            "metric_no_key",
            f"{table.name} has no key, so its rows cannot be counted reliably.",
            table=table.name,
        )
    for name in table.key:
        column = table.column(name)
        if column is None or not _allowed("key", access.of_column(name), table, column):
            raise _key_masked(table)


def _key_masked(table: Table) -> MetricError:
    return MetricError(
        "metric_key_masked",
        f"Rows cannot be counted reliably: the key of {table.name} is masked for you.",
        table=table.name,
    )


def _check_link(model: Model, access: dict[str, Access], link: Link) -> None:
    source, target = model.table(link.source), model.table(link.target)
    for left, right in zip(link.source_columns, link.target_columns, strict=True):
        states = (
            access[source.name].of_column(left),
            access[target.name].of_column(right),
        )
        if states == ("clear", "clear"):
            continue
        a, b = source.column(left), target.column(right)
        if (
            states == ("hash", "hash")
            and a is not None
            and b is not None
            and _same_type(a, b)
            and (not is_text(a) or (target.key_hash_safe and link.hash_safe))
        ):
            continue
        # One side clear and the other hashed never match.
        raise MetricError(
            "metric_link_masked",
            f"{source.name} and {target.name} cannot be linked reliably: "
            "a column that links them is masked for you.",
            source=source.name,
            target=target.name,
        )


_TEXT = re.compile(r"^(VARCHAR|TEXT|STRING)(\(\d+\))?$", re.IGNORECASE)


def _same_type(a: Column, b: Column) -> bool:
    """Equal values are written alike, so they hash alike."""
    if a.family == b.family == "integer":
        return True
    # A longer VARCHAR holds the same words: how the hashes of both sides meet
    # is what the check of the link found out.
    if _TEXT.match(a.type.strip()) and _TEXT.match(b.type.strip()):
        return True
    return bool(a.type) and a.type.strip().upper() == b.type.strip().upper()
