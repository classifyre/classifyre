"""What went wrong with tags in a run, and the words for it.

A tag problem never fails a scan (docs/prd/tags/01-model-and-guard.md, §6). It
is counted once per tag and reason, with up to three names, so that 10,000 wrong
values give one line. The API words the same problems in ``tag-problems.ts``;
``tag_problem_cases.json`` keeps both equal.
"""

from __future__ import annotations

import threading
from collections.abc import Iterable, Mapping, Sequence
from typing import Any

#: Names and values shown per problem. The count says the rest.
SHOWN = 3
#: Different problems kept per run: a notebook can invent a key per asset.
KEPT = 50
_TEXT_MAX = 80

#: Not a problem of the notebook: a person decided, and that is how it should be.
NOTES = frozenset({"person_set", "person_removed"})


def shown_value(value: Any) -> str:
    """A value in a warning. Lists and objects are named, never printed."""
    if value is None:
        return "nothing"
    if isinstance(value, str):
        return f'"{_cut(value, 40)}"'
    if isinstance(value, Mapping):
        return "an object"
    if isinstance(value, list | tuple | set):
        return "a list"
    return _cut(str(value), 40)


def suggestion(key: str, keys: Iterable[str]) -> str | None:
    """The one key that was probably meant."""
    wanted = _plain(key)
    best: tuple[int, str] | None = None
    for candidate in sorted(keys):
        distance = _distance(wanted, _plain(candidate))
        if distance <= min(2, (len(candidate) - 1) // 2) and (best is None or distance < best[0]):
            best = (distance, candidate)
    return best[1] if best else None


def problem_text(problem: Mapping[str, Any]) -> str:
    """One sentence, or two, for a person who never saw the code."""
    reason = problem.get("reason")
    count = int(problem.get("count") or 1)
    tag = f'Tag "{problem.get("tag")}"'
    got = ", ".join(problem.get("got") or [])
    needs = problem.get("needs")
    on = f"on {_assets(count)}{_names(problem)}"
    match reason:
        case "unknown":
            hint = problem.get("hint")
            meant = f' Did you mean "{hint}"?' if hint else ""
            return f"{tag} does not exist, skipped {on}.{meant}"
        case "off":
            return f"{tag} is switched off, skipped {on}."
        case "value":
            return f"{tag} needs {needs}{f', got {got}' if got else ''}, skipped {on}."
        case "size":
            return f"{tag}: the value is over 64 KB, skipped {on}."
        case "place":
            return f"{tag} can only be set on {needs}, skipped {on}."
        case "column":
            return f"{tag} names a column that does not exist ({got}), skipped {on}."
        case "stewards":
            return f"{tag} is set by owners and stewards only, skipped {on}."
        case "several":
            return f"{tag} takes one value and got several {on}. The first one counts."
        case "shape":
            return f"Tags must be a dictionary of key and value, got {got}, skipped {on}."
        case "person_set":
            return f"{tag}: a person set another value {on}. Theirs counts."
        case "person_removed":
            return f"{tag} was removed by a person {on}. It stays removed."
        case "missing_asset":
            verb = "does" if count == 1 else "do"
            return f"ctx.tag(): {_assets(count)} {verb} not exist in this workspace, skipped."
        case "own_asset":
            verb = "belongs" if count == 1 else "belong"
            return (
                f"ctx.tag(): {_assets(count)} {verb} to this source, skipped{_names(problem)}. "
                "Use Asset(tags=...) for them."
            )
        case "unsaved":
            return (
                f"ctx.tag(): {count} {'tag' if count == 1 else 'tags'} could not be saved. "
                "Tags from earlier scans were left as they are."
            )
        case _:
            return f"And {count} more {'problem' if count == 1 else 'problems'} with tags."


class TagProblems:
    """The problems of one asset, or of a whole run. Safe to share by threads."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._found: dict[tuple[str, str], dict[str, Any]] = {}
        self._more = 0

    def __bool__(self) -> bool:
        return bool(self._found or self._more)

    def add(
        self,
        reason: str,
        tag: str | None = None,
        *,
        name: str | None = None,
        count: int = 1,
        needs: str | None = None,
        got: Sequence[str] = (),
        hint: str | None = None,
    ) -> None:
        problem: dict[str, Any] = {"reason": reason, "count": count}
        if tag is not None:
            problem["tag"] = _cut(tag, _TEXT_MAX)
        if name:
            problem["names"] = [_cut(name, _TEXT_MAX)]
        if needs:
            problem["needs"] = needs
        if got:
            problem["got"] = list(got)
        if hint:
            problem["hint"] = hint
        self.merge([problem])

    def merge(self, problems: Iterable[Mapping[str, Any]]) -> None:
        with self._lock:
            for problem in problems:
                reason = str(problem.get("reason") or "")
                count = int(problem.get("count") or 1)
                key = (reason, str(problem.get("tag") or ""))
                known = self._found.get(key)
                if known is None:
                    if reason == "more" or len(self._found) >= KEPT:
                        self._more += count
                        continue
                    self._found[key] = {**problem, "count": count}
                    continue
                known["count"] += count
                for field in ("names", "got"):
                    merged = list(
                        dict.fromkeys([*known.get(field, []), *(problem.get(field) or [])])
                    )
                    if merged:
                        known[field] = merged[:SHOWN]

    def items(self) -> list[dict[str, Any]]:
        with self._lock:
            found = [dict(problem) for problem in self._found.values()]
            return [*found, {"reason": "more", "count": self._more}] if self._more else found

    def texts(self) -> list[str]:
        return [problem_text(problem) for problem in self.items()]


def _assets(count: int) -> str:
    return f"{count} {'asset' if count == 1 else 'assets'}"


def _names(problem: Mapping[str, Any]) -> str:
    names = problem.get("names") or []
    if not names:
        return ""
    more = " …" if int(problem.get("count") or 1) > len(names) else ""
    return f" ({', '.join(names)}{more})"


def _cut(text: str, limit: int) -> str:
    line = " ".join(text.split())
    return line if len(line) <= limit else f"{line[: limit - 1]}…"


def _plain(key: str) -> str:
    return key.strip().lower().replace("-", "_").replace(" ", "_")


def _distance(a: str, b: str) -> int:
    """Letters to add, drop or change to get from one to the other."""
    row = list(range(len(b) + 1))
    for i, left in enumerate(a, 1):
        previous, row[0] = row[0], i
        for j, right in enumerate(b, 1):
            previous, row[j] = (
                row[j],
                min(row[j] + 1, row[j - 1] + 1, previous + (left != right)),
            )
    return row[len(b)]
