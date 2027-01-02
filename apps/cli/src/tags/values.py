"""The check of a tag's value inside a scan.

The API decides whether a value is right; this only says so earlier, while the
notebook runs. It does not know what an email address or a period is: the API
sends every tag with a finished JSON Schema (``tag-values.ts``), and this runs
it. See docs/prd/tags/01-model-and-guard.md, section 4.
"""

from __future__ import annotations

import json
import re
from collections.abc import Iterator, Mapping
from typing import Any, Protocol

from jsonschema import Draft202012Validator
from jsonschema.exceptions import ValidationError
from jsonschema.validators import extend

MAX_BYTES = 64 * 1024


class _Pattern(Protocol):
    def search(self, text: str) -> Any: ...


def _compiled(pattern: str) -> _Pattern | None:
    """With RE2, which is never slow. Without it, only what cannot be."""
    try:
        import re2  # type: ignore[import-not-found, import-untyped, unused-ignore]
    except ImportError:
        return re.compile(pattern) if not _may_be_slow(pattern) else None
    try:
        compiled: _Pattern = re2.compile(pattern)
    except re2.error:
        return None
    return compiled


def _may_be_slow(pattern: str) -> bool:
    """Whether a repeat holds another repeat or a choice, such as ``(a+)+``.

    Python tries every way such a pattern can match. It is left to the API,
    which has a time limit.
    """
    try:
        parsed = re._parser.parse(pattern)  # type: ignore[attr-defined]
    except re.error:
        return True
    return _repeats(parsed, inside=False)


def _repeats(node: Any, *, inside: bool) -> bool:
    for op, value in node:
        name = str(op)
        if name in {"MAX_REPEAT", "MIN_REPEAT", "POSSESSIVE_REPEAT"}:
            _, most, body = value
            unbounded = most > 100
            if inside and unbounded:
                return True
            if _repeats(body, inside=inside or unbounded):
                return True
        elif name == "BRANCH":
            if inside or any(_repeats(branch, inside=inside) for branch in value[1]):
                return True
        elif name == "SUBPATTERN" and _repeats(value[3], inside=inside):
            return True
    return False


def _pattern(
    _validator: Any, pattern: str, instance: Any, _schema: Any
) -> Iterator[ValidationError]:
    if not isinstance(instance, str):
        return
    compiled = _compiled(pattern)
    if compiled is not None and not compiled.search(instance):
        yield ValidationError("does not match its pattern")


def _earliest(
    _validator: Any, limit: str, instance: Any, _schema: Any
) -> Iterator[ValidationError]:
    if isinstance(instance, str) and instance < limit:
        yield ValidationError(f"is before {limit}")


def _latest(_validator: Any, limit: str, instance: Any, _schema: Any) -> Iterator[ValidationError]:
    if isinstance(instance, str) and instance > limit:
        yield ValidationError(f"is after {limit}")


_Validator: Any = extend(
    Draft202012Validator,
    {"pattern": _pattern, "x-earliest": _earliest, "x-latest": _latest},
)


class TagCheck:
    """Whether a value is one the tag allows."""

    def __init__(self, schema: Mapping[str, Any], expects: str) -> None:
        self._validator = _Validator(dict(schema))
        self.expects = expects

    def allows(self, value: Any) -> bool:
        return bool(self._validator.is_valid(value))


def fits_size(value: Any) -> bool:
    """Whether the value is JSON of at most 64 KB."""
    try:
        text = json.dumps(value, ensure_ascii=False, allow_nan=False)
    except (TypeError, ValueError):
        return False
    return len(text.encode("utf-8")) <= MAX_BYTES
