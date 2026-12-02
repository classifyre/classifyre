"""Centralized Phase 1.5 asset sampling for ``ASSET_SAMPLING_MODE = "platform"`` sources.

Phase 1 (``source.extract_raw()``) discovers *all* top-level assets metadata-only
and persists them immediately so Data Query and asset search see the complete
catalog right away. This module then partitions those discovered assets into:

* ``selected`` — assets that proceed to child expansion (Phase 1.6) and detector
  processing (Phase 2), and
* ``skipped`` — assets marked ``SKIPPED`` on the runner and evicted from any
  temporary cache without ever entering Phase 2.

Centralizing asset-level sampling here removes duplicated ``_apply_sampling`` /
``_sample_*`` / reservoir logic from every enumerable connector while preserving
each source's ordering semantics (via ``asset_sampling_rank``), per-group
sampling (via ``asset_sampling_group``), and exempt container/table assets (via
``asset_is_sampling_exempt``).
"""

from __future__ import annotations

import random
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from ..models.generated_single_asset_scan_results import SingleAssetScanResults
    from ..sources.base import BaseSource


@dataclass(frozen=True)
class SamplingSelection:
    """Result of Phase 1.5 asset sampling."""

    selected: list[SingleAssetScanResults]
    skipped: list[SingleAssetScanResults]


def _select_latest(
    items: list[SingleAssetScanResults],
    *,
    source: BaseSource,
    limit: int,
    rng: random.Random | None,
) -> list[SingleAssetScanResults]:
    ranked_items: list[tuple[Any, str, int, SingleAssetScanResults]] = []
    unranked_items: list[SingleAssetScanResults] = []
    for index, asset in enumerate(items):
        rank, ident = source.asset_sampling_rank(asset)
        if rank is None:
            unranked_items.append(asset)
        else:
            ranked_items.append((rank, str(ident), index, asset))

    if not ranked_items:
        if limit >= len(items):
            return list(items)
        if source.asset_sampling_fallback_to_random():
            picker = rng if rng is not None else random
            return list(picker.sample(items, k=limit))
        return list(items[:limit])

    try:
        ranked_items.sort(key=lambda entry: (entry[0], entry[1]), reverse=True)
    except TypeError:
        ranked_items.sort(key=lambda entry: (str(entry[0]), entry[1]), reverse=True)

    ordered = [entry[3] for entry in ranked_items]
    if unranked_items:
        ordered.extend(unranked_items)
    return ordered[:limit]


def select_assets_for_processing(
    source: BaseSource,
    assets: list[SingleAssetScanResults],
    *,
    rng: random.Random | None = None,
) -> SamplingSelection:
    """Partition discovered assets into ``(selected, skipped)`` for Phase 2.

    For ``ASSET_SAMPLING_MODE`` values other than ``"platform"`` (or when
    ``should_sample_discovered_assets()`` returns False, or ``strategy == "ALL"``),
    every asset is selected and none are skipped.
    """
    if not assets or not source.should_sample_discovered_assets():
        return SamplingSelection(selected=list(assets), skipped=[])

    strategy = source.sampling_strategy()
    if strategy == "ALL":
        return SamplingSelection(selected=list(assets), skipped=[])

    limit = max(1, source.sampling_window_size())
    default_key = "assets"

    selected_hashes: set[str] = set()
    selected: list[SingleAssetScanResults] = []
    groups: dict[str, list[SingleAssetScanResults]] = {}
    for asset in assets:
        if source.asset_is_sampling_exempt(asset):
            asset_hash = str(asset.hash)
            if asset_hash not in selected_hashes:
                selected_hashes.add(asset_hash)
                selected.append(asset)
            continue
        group_key = source.asset_sampling_group(asset) or default_key
        groups.setdefault(group_key, []).append(asset)

    picker = rng if rng is not None else random

    for group_items in groups.values():
        if not group_items:
            continue

        if strategy == "RANDOM":
            chosen = (
                list(group_items)
                if limit >= len(group_items)
                else list(picker.sample(group_items, k=limit))
            )
        elif strategy == "LATEST":
            chosen = _select_latest(group_items, source=source, limit=limit, rng=rng)
        else:
            raise ValueError(f"Unsupported sampling strategy: {strategy!r}")

        for asset in chosen:
            asset_hash = str(asset.hash)
            if asset_hash not in selected_hashes:
                selected_hashes.add(asset_hash)
                selected.append(asset)

    skipped = [asset for asset in assets if str(asset.hash) not in selected_hashes]
    return SamplingSelection(selected=selected, skipped=skipped)
