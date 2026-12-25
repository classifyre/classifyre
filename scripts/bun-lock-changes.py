#!/usr/bin/env python3
"""Lists the packages whose versions differ between two bun.lock files."""

import re
import sys
from pathlib import Path


def versions(path: str) -> dict[str, set[str]]:
    found: dict[str, set[str]] = {}
    entry = re.compile(r'^    "[^"]+": \["((?:@[^/"]+/)?[^@"]+)@([^"]+)"', re.MULTILINE)
    for name, version in entry.findall(Path(path).read_text()):
        if not version.startswith("workspace:"):
            found.setdefault(name, set()).add(version)
    return found


def main() -> None:
    before, after = versions(sys.argv[1]), versions(sys.argv[2])
    for name in sorted(before.keys() | after.keys()):
        old, new = before.get(name, set()), after.get(name, set())
        if old != new:
            left, right = (", ".join(sorted(v)) or "none" for v in (old, new))
            print(f"{name}: {left} -> {right}")


if __name__ == "__main__":
    main()
