"""Object detection pipeline runner."""

from __future__ import annotations

from typing import Any

from ....models.generated_detectors import ObjectDetectionPipelineSchema
from ....models.generated_single_asset_scan_results import DetectionResult, Location
from ._base import _resolve_pipeline_severity
from ._vision_base import _VisionPipelineRunner


class ObjectDetectionRunner(_VisionPipelineRunner):
    """Object detection via a single HuggingFace object-detection pipeline."""

    _task_name = "object-detection"
    _runner_label = "object_detection"
    _default_confidence = 0.5

    def __init__(
        self,
        schema: ObjectDetectionPipelineSchema,
        detector_key: str = "",
        detector_name: str = "",
    ) -> None:
        super().__init__(
            schema=schema,
            model_id=schema.model,
            detector_key=detector_key,
            detector_name=detector_name,
        )

    def _extra_pipeline_kwargs(self) -> dict[str, Any]:
        nms = getattr(self._schema.nms_threshold, "root", self._schema.nms_threshold)
        return {"threshold": nms} if nms is not None else {}

    def _parse_predictions(
        self,
        predictions: list[dict[str, Any]],
        image: Any,
        page_index: int,
        multi_page: bool,
        threshold: float,
    ) -> list[DetectionResult]:
        results: list[DetectionResult] = []
        for det in predictions:
            label: str = det.get("label", "unknown")
            score: float = float(det.get("score", 0.0))
            box: dict[str, int] = det.get("box", {})
            if score < threshold:
                continue
            if self._schema.min_box_area is not None:
                w = max(0, box.get("xmax", 0) - box.get("xmin", 0))
                h = max(0, box.get("ymax", 0) - box.get("ymin", 0))
                if w * h < self._schema.min_box_area:
                    continue
            severity = _resolve_pipeline_severity(label, self._schema.severity_map)
            page_prefix = f"page {page_index + 1} " if multi_page else ""
            metadata: dict[str, Any] = {
                "box": box,
                "score": score,
                "image_size": f"{image.size[0]}x{image.size[1]}",
                "model": self._effective_model_id,
            }
            if multi_page:
                metadata["page"] = page_index + 1
            results.append(
                self._make_result(
                    finding_type=label,
                    category="CONTENT",
                    severity=severity,
                    confidence=score,
                    matched_content=label,
                    location=Location(
                        description=(
                            f"{page_prefix}box xmin={box.get('xmin')} ymin={box.get('ymin')}"
                            f" xmax={box.get('xmax')} ymax={box.get('ymax')}"
                        ),
                    ),
                    metadata=metadata,
                )
            )
        return results

    def _post_process(self, results: list[DetectionResult]) -> list[DetectionResult]:
        ordered = super()._post_process(results)
        if self._schema.top_k is not None:
            return ordered[: self._schema.top_k]
        return ordered
