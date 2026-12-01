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
each source's ordering semantics (via ``asset_sampling_rank``), per-group cursors
(via ``asset_sampling_group``), exempt container/table assets (via
``asset_is_sampling_exempt``), and multi-run tabular row sweeps (via
``PayloadWindowStore`` / ``is_sweeping_asset``).
"""

from __future__ import annotations

import random
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from ..models.generated_single_asset_scan_results import SingleAssetScanResults
    from ..sources.base import BaseSource
    from .payload_window import PayloadWindowStore


@dataclass(frozen=True)
class SamplingSelection:
    """Result of Phase 1.5 asset sampling."""

    selected: list[SingleAssetScanResults]
    skipped: list[SingleAssetScanResults]


def _sampling_strategy(source: BaseSource) -> str:
    recipe_sampling = source.recipe.get("sampling") if isinstance(source.recipe, dict) else None
    raw = recipe_sampling.get("strategy") if isinstance(recipe_sampling, dict) else None
    if raw is None:
        config = getattr(source, "config", None)
        sampling = getattr(config, "sampling", None) if config is not None else None
        raw = getattr(sampling, "strategy", None)
    if hasattr(raw, "value"):
        raw = raw.value
    return str(raw or "AUTOMATIC").strip().upper()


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


def _is_sweeping(
    asset: SingleAssetScanResults,
    source: BaseSource,
    payload_windows: PayloadWindowStore | None,
) -> bool:
    if source.is_sweeping_asset(asset):
        return True
    if payload_windows is not None and payload_windows.persists_cursor:
        prior = payload_windows.prior_for(asset)
        if prior is not None and not prior.exhausted:
            return True
    return False


def select_assets_for_processing(
    source: BaseSource,
    assets: list[SingleAssetScanResults],
    payload_windows: PayloadWindowStore | None = None,
    *,
    rng: random.Random | None = None,
) -> SamplingSelection:
    """Partition discovered assets into ``(selected, skipped)`` for Phase 2.

    For ``ASSET_SAMPLING_MODE`` values other than ``"platform"`` (or when
    ``should_sample_discovered_assets()`` returns False, or ``strategy == "ALL"``),
    every asset is selected and none are skipped.
    """
    if not assets or not source.should_sample_discovered_assets():
        selected = list(assets)
        source.finalize_asset_sampling(selected=selected, skipped=[])
        return SamplingSelection(selected=selected, skipped=[])

    strategy = _sampling_strategy(source)
    if strategy == "ALL":
        selected = list(assets)
        source.finalize_asset_sampling(selected=selected, skipped=[])
        return SamplingSelection(selected=selected, skipped=[])

    limit = max(1, source.sampling_window_size())
    default_key = source.asset_sampling_cursor_key()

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

    for group_key, group_items in groups.items():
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
        elif strategy == "AUTOMATIC":
            source.prepare_automatic_sampling(group_items)
            chosen = list(
                source.automatic_window(
                    group_items,
                    key=group_key,
                    order=source.asset_sampling_rank,
                )
            )
            chosen_hashes = {str(asset.hash) for asset in chosen}
            for asset in group_items:
                asset_hash = str(asset.hash)
                if asset_hash not in chosen_hashes and _is_sweeping(asset, source, payload_windows):
                    chosen.append(asset)
                    chosen_hashes.add(asset_hash)
        else:
            # Unknown strategy: fail open and process everything.
            chosen = list(group_items)

        for asset in chosen:
            asset_hash = str(asset.hash)
            if asset_hash not in selected_hashes:
                selected_hashes.add(asset_hash)
                selected.append(asset)

    skipped = [asset for asset in assets if str(asset.hash) not in selected_hashes]
    source.finalize_asset_sampling(selected=selected, skipped=skipped)
    return SamplingSelection(selected=selected, skipped=skipped)
