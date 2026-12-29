"""Image classification pipeline runner."""

from __future__ import annotations

from typing import Any

from ....models.generated_detectors import ImageClassificationPipelineSchema
from ....models.generated_single_asset_scan_results import DetectionResult
from ._base import _DEFAULT_IMAGE_CLASSIFICATION_MODEL, _resolve_pipeline_severity
from ._vision_base import _VisionPipelineRunner


class ImageClassificationRunner(_VisionPipelineRunner):
    """Image classification via a single HuggingFace image-classification pipeline."""

    _task_name = "image-classification"
    _runner_label = "image_classification"
    _default_confidence = 0.0

    def __init__(
        self,
        schema: ImageClassificationPipelineSchema,
        detector_key: str = "",
        detector_name: str = "",
    ) -> None:
        super().__init__(
            schema=schema,
            model_id=schema.model or _DEFAULT_IMAGE_CLASSIFICATION_MODEL,
            detector_key=detector_key,
            detector_name=detector_name,
        )

    def _extra_pipeline_kwargs(self) -> dict[str, Any]:
        kwargs: dict[str, Any] = {}
        if self._schema.top_k is not None:
            kwargs["top_k"] = self._schema.top_k
        if self._schema.function_to_apply is not None:
            kwargs["function_to_apply"] = str(self._schema.function_to_apply)
        return kwargs

    def _parse_predictions(
        self,
        predictions: list[dict[str, Any]],
        image: Any,
        page_index: int,
        multi_page: bool,
        threshold: float,
    ) -> list[DetectionResult]:
        results: list[DetectionResult] = []
        for pred in predictions:
            label: str = pred.get("label", "unknown")
            score: float = float(pred.get("score", 0.0))
            if score < threshold:
                continue
            severity = _resolve_pipeline_severity(label, self._schema.severity_map)
            page_suffix = f" (page {page_index + 1})" if multi_page else ""
            metadata: dict[str, Any] = {
                "image_size": f"{image.size[0]}x{image.size[1]}",
                "image_mode": image.mode,
                "model": self._model_id,
            }
            if multi_page:
                metadata["page"] = page_index + 1
            results.append(
                self._make_result(
                    finding_type=f"classification:{label}",
                    category="CONTENT",
                    severity=severity,
                    confidence=score,
                    matched_content=f"Image classified as: {label} ({score:.3f}){page_suffix}",
                    location=None,
                    metadata=metadata,
                )
            )
        return results
