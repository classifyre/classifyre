"""Helpers for optional detector dependencies."""

from __future__ import annotations

from types import ModuleType

from src.utils.optional_deps import MissingOptionalDependencyError, load_optional_module


class MissingDependencyError(MissingOptionalDependencyError):
    """Raised when an optional detector dependency is unavailable or invalid."""

    def __init__(
        self,
        detector_name: str,
        dependencies: list[str],
        uv_groups: list[str],
        detail: str | None = None,
    ) -> None:
        self.detector_name = detector_name
        super().__init__(detector_name, "detector", dependencies, uv_groups, detail=detail)


def require_module(
    module_name: str,
    detector_name: str,
    uv_groups: list[str],
    detail: str | None = None,
) -> ModuleType:
    """Import a module or raise a MissingDependencyError with uv guidance."""
    return load_optional_module(
        module_name,
        detector_name,
        uv_groups,
        error_factory=MissingDependencyError,
        detail=detail,
    )


def ensure_torch(detector_name: str, uv_groups: list[str]) -> ModuleType:
    """Verify PyTorch is importable and looks like a valid install."""
    torch_module = require_module("torch", detector_name, uv_groups)
    if not hasattr(torch_module, "no_grad") or not hasattr(torch_module, "_utils"):
        raise MissingDependencyError(
            detector_name=detector_name,
            dependencies=["torch"],
            uv_groups=uv_groups,
            detail=(
                "Detected an incomplete or shadowed PyTorch install. "
                "Reinstall torch via uv for this environment."
            ),
        )
    return torch_module
