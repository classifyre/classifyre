"""Helpers for optional source dependencies."""

from __future__ import annotations

from types import ModuleType

from src.utils.optional_deps import MissingOptionalDependencyError, load_optional_module


class MissingSourceDependencyError(MissingOptionalDependencyError):
    """Raised when an optional source dependency is unavailable."""

    def __init__(
        self,
        source_name: str,
        dependencies: list[str],
        uv_groups: list[str],
        detail: str | None = None,
    ) -> None:
        self.source_name = source_name
        super().__init__(source_name, "source", dependencies, uv_groups, detail=detail)


def require_module(
    module_name: str,
    source_name: str,
    uv_groups: list[str],
    detail: str | None = None,
) -> ModuleType:
    """Import a module or raise MissingSourceDependencyError with uv guidance."""
    return load_optional_module(
        module_name,
        source_name,
        uv_groups,
        error_factory=MissingSourceDependencyError,
        detail=detail,
    )
