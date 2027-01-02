import importlib
import inspect
import logging
import pkgutil
import re
from typing import Any

from .base import BaseSource

logger = logging.getLogger(__name__)

_registry: dict[str, type[BaseSource]] = {}
_fully_discovered = False
_VALID_SOURCE_MODULE_RE = re.compile(r"^[a-z0-9_]+$")


def _register_module_sources(module_name: str) -> None:
    """Import *module_name* and register any concrete BaseSource subclasses."""
    module = importlib.import_module(module_name)
    for attr_name in dir(module):
        attr = getattr(module, attr_name)
        if (
            isinstance(attr, type)
            and issubclass(attr, BaseSource)
            and attr is not BaseSource
            and not inspect.isabstract(attr)
        ):
            source_type = getattr(attr, "source_type", None)
            if not source_type:
                # Fallback: PostgreSQLSource -> postgresql
                source_type = attr.__name__.replace("Source", "").lower()

            if source_type in _registry:
                if _registry[source_type] is not attr:
                    logger.warning(
                        f"Duplicate source type '{source_type}' registered by {attr.__name__}"
                    )
            else:
                _registry[source_type] = attr
                logger.debug(f"Registered source type '{source_type}' from {module_name}")


def _load_source_by_type(source_type: str) -> type[BaseSource] | None:
    """Lazily import just the requested connector package instead of all 44+ sources."""
    if source_type in _registry:
        return _registry[source_type]
    if not _VALID_SOURCE_MODULE_RE.match(source_type):
        return None
    module_name = f"{__name__}.{source_type}.source"
    try:
        _register_module_sources(module_name)
    except ModuleNotFoundError as exc:
        # Only swallow when the source module itself does not exist; missing
        # optional third-party deps are handled lazily inside each connector.
        if exc.name in {module_name, f"{__name__}.{source_type}"}:
            return None
        logger.debug(
            "Lazy import of %s raised %s; falling back to full discovery", module_name, exc
        )
    except Exception as exc:
        logger.debug("Lazy import of %s failed: %s", module_name, exc)
    return _registry.get(source_type)


def _discover_sources() -> None:
    """
    Automatically discover and register all BaseSource subclasses
    in the subpackages of src.sources.
    """
    global _fully_discovered  # noqa: PLW0603
    if _fully_discovered:
        return

    # Iterate over all subpackages in the current directory
    for _loader, module_name, is_pkg in pkgutil.walk_packages(__path__, __name__ + "."):
        if is_pkg:
            continue

        try:
            _register_module_sources(module_name)
        except Exception as e:
            logger.error(f"Failed to import module {module_name}: {e}")
    _fully_discovered = True


def get_source(
    recipe: dict[str, Any],
    source_id: str | None = None,
    runner_id: str | None = None,
) -> BaseSource:
    """
    Factory function to create a source instance from a recipe.

    Args:
        recipe: Source configuration
        source_id: Optional source ID for asset attribution
        runner_id: Optional runner ID for tracking
    """
    source_type = recipe.get("type", "").lower()
    if not source_type:
        raise ValueError("Recipe must have a 'type' field")

    source_class = _load_source_by_type(source_type)
    if not source_class:
        _discover_sources()
        source_class = _registry.get(source_type)
    if not source_class:
        available = ", ".join(sorted(_registry.keys()))
        raise ValueError(f"Source type '{source_type}' not found. Available sources: {available}")

    # Prefer passing source_id + runner_id for full attribution.
    try:
        return source_class(recipe, source_id=source_id, runner_id=runner_id)
    except TypeError:
        try:
            return source_class(recipe, runner_id=runner_id)
        except TypeError:
            return source_class(recipe)


def list_available_sources() -> list[str]:
    """Return a list of all registered source types."""
    _discover_sources()
    return sorted(_registry.keys())
