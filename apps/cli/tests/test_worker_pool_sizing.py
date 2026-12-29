"""How many detector workers a scan starts for its memory limit."""

from unittest.mock import patch

from src.pipeline import worker_pool
from src.pipeline.worker_pool import ML_WORKER_MB, compute_pool_workers


def test_a_7_gib_scan_with_a_model_starts_two_workers() -> None:
    # Three at GLiNER2's 2.0 GB peak, plus the rest of the scan, do not fit in
    # 7 GiB: such a scan was killed on 2026-11-30.
    with (
        patch.object(worker_pool, "get_effective_cpu_count", return_value=4),
        patch.object(worker_pool, "get_effective_memory_mb", return_value=7168),
    ):
        assert compute_pool_workers(per_worker_mb=ML_WORKER_MB) == 2
        assert compute_pool_workers() == 3
