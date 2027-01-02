"""The tags of a workspace as a scan knows them, and the check of what a notebook said.

The API sends every tag with the recipe. ``TagBook.check`` turns what a notebook
wrote into the value to store, or into a problem that is counted and reported.
It never raises: a tag must not stop a scan. The API checks again and decides.
"""

from __future__ import annotations

import json
from collections.abc import Collection, Mapping
from dataclasses import dataclass
from typing import Any, Final

from .problems import TagProblems, shown_value, suggestion
from .values import TagCheck, fits_size

#: What ``check`` returns for a tag that is left out.
SKIPPED: Final = object()

_PLACES = {"asset": "assets", "column": "columns", "data_product": "Data Products", "link": "links"}


@dataclass(frozen=True)
class SaidTag:
    """One tag as a notebook wrote it."""

    key: str
    value: Any
    column: str | None = None
    #: ``value`` is a list of values written one by one under the same key.
    several: bool = False
    severity: str | None = None


class TagBook:
    def __init__(self, tags: Mapping[str, Mapping[str, Any]], off: Collection[str] = ()) -> None:
        self._tags = dict(tags)
        self._off = frozenset(off)
        self._checks = {
            key: TagCheck(check["json_schema"], str(check.get("expects") or "another value"))
            for key, tag in self._tags.items()
            if isinstance(check := tag.get("runtime_check"), Mapping)
            and isinstance(check.get("json_schema"), Mapping)
        }

    @classmethod
    def from_recipe(cls, recipe: Mapping[str, Any]) -> TagBook:
        tags: dict[str, Mapping[str, Any]] = {}
        off: set[str] = set()
        entries = recipe.get("detectors")
        for entry in entries if isinstance(entries, list) else []:
            config = entry.get("config") if isinstance(entry, Mapping) else None
            schema = config.get("pipeline_schema") if isinstance(config, Mapping) else None
            if not isinstance(schema, Mapping) or schema.get("type") != "TAG":
                continue
            key = str(config.get("custom_detector_key") or "") if config else ""
            if entry.get("enabled", True):
                tags[key] = schema
            else:
                off.add(key)
        return cls(tags, off)

    def check(self, said: SaidTag, *, name: str, columns: Any, problems: TagProblems) -> Any:
        """The value to store, or ``SKIPPED`` after noting why."""
        key = said.key
        tag = self._tags.get(key)
        if tag is None:
            if key in self._off:
                problems.add("off", key, name=name)
            else:
                problems.add("unknown", key, name=name, hint=suggestion(key, self._tags))
            return SKIPPED

        kind = tag.get("value") or {}
        if kind.get("kind") == "label" and said.value is False:
            # "Not this one" is an answer, not a mistake.
            return SKIPPED
        places = tag.get("applies_to") or ["asset"]
        if ("column" if said.column is not None else "asset") not in places:
            needs = " and ".join(_PLACES.get(place, place) for place in places)
            problems.add("place", key, name=name, needs=needs)
            return SKIPPED
        if tag.get("assignable_by") == "stewards":
            problems.add("stewards", key, name=name)
            return SKIPPED
        known = _column_names(columns)
        if said.column is not None and known and said.column not in known:
            problems.add("column", key, name=name, got=[shown_value(said.column)])
            return SKIPPED

        value = self._one_value(said, kind, name, problems)
        if not fits_size(value):
            problems.add("size", key, name=name)
            return SKIPPED
        check = self._checks.get(key)
        if check is not None and not check.allows(value):
            # Free text may be personal data, so a warning never repeats it.
            got = [shown_value(value)] if kind else []
            problems.add("value", key, name=name, needs=check.expects, got=got)
            return SKIPPED
        return _choice_keys(kind, value)

    def reports_finding(self, key: str) -> bool:
        """Whether this tag also creates a finding. Tags from before this setting do."""
        return (self._tags.get(key) or {}).get("report_finding") is not False

    @staticmethod
    def _one_value(said: SaidTag, kind: Mapping[str, Any], name: str, problems: TagProblems) -> Any:
        values = said.value if said.several else [said.value]
        if not kind:
            return free_text(values)
        if not said.several:
            return said.value
        if kind.get("kind") == "choice" and kind.get("multiple"):
            flat = [v for value in values for v in (value if isinstance(value, list) else [value])]
            return list(dict.fromkeys(v if isinstance(v, str) else json.dumps(v) for v in flat))
        problems.add("several", said.key, name=name)
        return values[0]


def free_text(values: list[Any]) -> str:
    """As tags were before they had kinds: everything is text, several are joined."""
    return ", ".join(str(value).strip() for value in values)


def tag_text(value: Any) -> str:
    """A value as the finding of a tag shows it."""
    if isinstance(value, str):
        return value.strip()
    if isinstance(value, list):
        return ", ".join(tag_text(item) for item in value)
    return json.dumps(value, ensure_ascii=False, sort_keys=True)


def _choice_keys(kind: Mapping[str, Any], value: Any) -> Any:
    """A choice written by its label becomes its key, as it is stored."""
    if kind.get("kind") != "choice":
        return value
    options = kind.get("options") or []
    keys = {option["label"]: option["key"] for option in options}
    keys.update({option["key"]: option["key"] for option in options})
    if isinstance(value, list):
        return list(dict.fromkeys(keys.get(item, item) for item in value))
    return [keys.get(value, value)] if kind.get("multiple") else keys.get(value, value)


def _column_names(columns: Any) -> set[str]:
    """``metadata["columns"]``: names, or objects with a name. Empty: not known."""
    if not isinstance(columns, list):
        return set()
    names = (c.get("name") if isinstance(c, Mapping) else c for c in columns)
    return {name for name in names if isinstance(name, str) and name}
