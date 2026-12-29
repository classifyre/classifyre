"""Shared deferred HuggingFace vision pipeline base class for custom runners."""

from __future__ import annotations

import logging
from typing import Any

from ....models.generated_single_asset_scan_results import DetectionResult
from ...dependencies import MissingDependencyError, ensure_torch, require_module
from ._base import _IMAGE_INPUT_CONTENT_TYPES, BaseRunner, _load_input_images

logger = logging.getLogger(__name__)


class _VisionPipelineRunner(BaseRunner):
    """Common deferred pipeline loading and image/PDF iteration for vision runners."""

    _task_name: str = ""
    _runner_label: str = ""
    _default_confidence: float = 0.0

    def __init__(
        self,
        schema: Any,
        model_id: str,
        detector_key: str = "",
        detector_name: str = "",
    ) -> None:
        self._schema = schema
        self._model_id = model_id
        self._detector_key = detector_key
        self._detector_name = detector_name
        self._pipe: Any | None = None
        self._pil: Any | None = None
        self._load_error: str | None = None

    @property
    def _effective_model_id(self) -> str:
        return getattr(self, "_model_id", None) or str(getattr(self._schema, "model", ""))

    def _extra_pipeline_kwargs(self) -> dict[str, Any]:
        return {}

    def _ensure_pipeline(self) -> Any | None:
        if self._pipe is not None:
            return self._pipe
        if self._load_error is not None:
            return None
        schema = self._schema
        try:
            ensure_torch(self._runner_label, ["custom", "detectors"])
            transformers = require_module(
                "transformers", self._runner_label, ["custom", "detectors"]
            )
            self._pil = require_module("PIL.Image", self._runner_label, ["custom", "detectors"])
            pipeline_kwargs: dict[str, Any] = {
                "model": self._effective_model_id,
                "device": schema.device or "cpu",
                **self._extra_pipeline_kwargs(),
            }
            if schema.model_revision:
                pipeline_kwargs["revision"] = schema.model_revision
            try:
                self._pipe = transformers.pipeline(self._task_name, **pipeline_kwargs)
            except ImportError as exc:
                raise MissingDependencyError(
                    self._runner_label,
                    ["custom", "detectors"],
                    ["custom", "detectors"],
                    f"{type(self).__name__} requires additional dependencies: {exc}",
                ) from exc
            return self._pipe
        except Exception as exc:
            self._load_error = str(exc)
            raise RuntimeError(
                f"{self._runner_label} model '{self._effective_model_id}' failed to load for "
                f"detector '{self._detector_key}': {exc}"
            ) from exc

    def run(self, text: str) -> None:  # type: ignore[override]  # pragma: no cover
        raise NotImplementedError(f"{type(self).__name__} uses detect() directly")

    def _parse_predictions(
        self,
        predictions: list[dict[str, Any]],
        image: Any,
        page_index: int,
        multi_page: bool,
        threshold: float,
    ) -> list[DetectionResult]:
        raise NotImplementedError

    def _post_process(self, results: list[DetectionResult]) -> list[DetectionResult]:
        results.sort(key=lambda r: r.confidence, reverse=True)
        return results

    def detect(self, content: str | bytes, content_type: str) -> list[DetectionResult]:
        if isinstance(content, str):
            logger.warning("%s: received string content, expected bytes", self._runner_label)
            return []
        pipe = self._ensure_pipeline()
        if pipe is None:
            return []
        images = _load_input_images(content, content_type, self._pil)
        if not images:
            return []
        schema = self._schema
        threshold = (
            schema.confidence_threshold
            if schema.confidence_threshold is not None
            else self._default_confidence
        )
        multi_page = len(images) > 1
        results: list[DetectionResult] = []
        for page_index, image in images:
            try:
                predictions: list[dict[str, Any]] = pipe(image) or []
                results.extend(
                    self._parse_predictions(predictions, image, page_index, multi_page, threshold)
                )
            except Exception as exc:
                logger.error(
                    "%s error (model=%s): %s",
                    self._runner_label,
                    self._effective_model_id,
                    exc,
                    exc_info=True,
                )
        return self._post_process(results)

    def get_supported_content_types(self) -> list[str]:
        return list(_IMAGE_INPUT_CONTENT_TYPES)
