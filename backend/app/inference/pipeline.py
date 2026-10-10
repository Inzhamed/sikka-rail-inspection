"""Two-stage inspection pipeline: find the rail, then look for defects on it."""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Literal

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps

from app.config import Settings
from app.defect_classes import CLASS_INFO, is_defect
from app.inference.yolo_onnx import Detection, YoloOnnx

RailCropMode = Literal["auto", "always", "never"]
RailDetection = Literal["cropped", "not_found", "skipped"]


@dataclass
class FoundObject:
    label: str
    confidence: float
    box: tuple[int, int, int, int]  # in ROI pixel coordinates


@dataclass
class AnalysisResult:
    original: Image.Image
    roi: Image.Image
    annotated: Image.Image
    rail_detection: RailDetection
    rail_confidence: float | None
    rail_box: tuple[int, int, int, int] | None  # in original pixel coordinates
    rotated: bool
    detections: list[FoundObject] = field(default_factory=list)
    timings_ms: dict[str, float] = field(default_factory=dict)


class InspectionPipeline:
    def __init__(self, rail_model: YoloOnnx, defect_model: YoloOnnx, settings: Settings) -> None:
        self.rail_model = rail_model
        self.defect_model = defect_model
        self.settings = settings

    @classmethod
    def from_settings(cls, settings: Settings) -> InspectionPipeline | None:
        rail_path = settings.models_dir / settings.rail_model_file
        defect_path = settings.models_dir / settings.defect_model_file
        if not (rail_path.is_file() and defect_path.is_file()):
            return None
        return cls(YoloOnnx(rail_path), YoloOnnx(defect_path), settings)

    @property
    def defect_labels(self) -> list[str]:
        return list(self.defect_model.names.values())

    def analyze(self, image: Image.Image, rail_crop: RailCropMode = "auto") -> AnalysisResult:
        """Inspect one photo.

        ``rail_crop="auto"`` crops colour photos to the rail first, and sends grayscale
        images straight to the defect model: grayscale images are already rail-head
        close-ups like the training data, and the rail model (trained on colour
        side-view photos) crops them badly.
        """
        started = time.perf_counter()
        image = image.convert("RGB")

        rail = None
        if rail_crop == "always" or (rail_crop == "auto" and not is_grayscale(image)):
            # Stage 1: locate the rail so the defect model only sees the rail head.
            rails = self.rail_model.predict(
                image, conf=self.settings.rail_confidence, iou=self.settings.nms_iou, resize="letterbox", max_det=5
            )
            rail = max(rails, key=lambda d: d.confidence) if rails else None
            rail_detection: RailDetection = "cropped" if rail else "not_found"
        else:
            rail_detection = "skipped"
        rail_done = time.perf_counter()

        rail_box = _expand(rail.box, image.size) if rail else None
        roi = image.crop(rail_box) if rail_box else image.copy()

        # The training images show the rail running vertically, so turn landscape crops upright.
        rotated = roi.width > roi.height
        if rotated:
            roi = roi.transpose(Image.Transpose.ROTATE_270)

        # Stage 2: the defect model was trained on grayscale images only.
        model_input = ImageOps.grayscale(roi).convert("RGB")
        found = self.defect_model.predict(
            model_input,
            conf=self.settings.defect_confidence,
            iou=self.settings.nms_iou,
            resize="stretch",
            border=self.settings.defect_border_px,
        )
        defects_done = time.perf_counter()

        detections = [_to_found(d) for d in sorted(found, key=lambda d: d.confidence, reverse=True)]
        return AnalysisResult(
            original=image,
            roi=roi,
            annotated=draw_detections(roi, detections),
            rail_detection=rail_detection,
            rail_confidence=round(rail.confidence, 4) if rail else None,
            rail_box=rail_box,
            rotated=rotated,
            detections=detections,
            timings_ms={
                "rail": round((rail_done - started) * 1000, 1),
                "defects": round((defects_done - rail_done) * 1000, 1),
                "total": round((time.perf_counter() - started) * 1000, 1),
            },
        )


def is_grayscale(image: Image.Image, tolerance: float = 3.0) -> bool:
    """True when the colour channels are (almost) identical, e.g. an inspection-camera frame."""
    small = np.asarray(image.convert("RGB").resize((64, 64)), dtype=np.int16)
    spread = small.max(axis=2) - small.min(axis=2)
    return float(spread.mean()) < tolerance


def _expand(box: tuple[float, float, float, float], size: tuple[int, int]) -> tuple[int, int, int, int]:
    x1, y1, x2, y2 = box
    margin = max(6.0, 0.02 * max(x2 - x1, y2 - y1))
    width, height = size
    return (
        int(max(0, x1 - margin)),
        int(max(0, y1 - margin)),
        int(min(width, x2 + margin)),
        int(min(height, y2 + margin)),
    )


def _to_found(detection: Detection) -> FoundObject:
    x1, y1, x2, y2 = detection.box
    return FoundObject(detection.label, round(detection.confidence, 4), (round(x1), round(y1), round(x2), round(y2)))


def draw_detections(image: Image.Image, detections: list[FoundObject]) -> Image.Image:
    canvas = image.convert("RGB").copy()
    draw = ImageDraw.Draw(canvas)
    line = max(2, round(min(canvas.size) / 160))
    font = ImageFont.load_default(size=max(12, round(min(canvas.size) / 22)))

    # Draw "Healthy" (whole-image) boxes first so real defects stay on top.
    for detection in sorted(detections, key=lambda d: is_defect(d.label)):
        info = CLASS_INFO.get(detection.label, {})
        color = info.get("color", "#3b82f6")
        draw.rectangle(detection.box, outline=color, width=line)
        caption = f"{info.get('display', detection.label)} {detection.confidence:.0%}"
        left, top = detection.box[0], detection.box[1]
        text_box = draw.textbbox((left, top), caption, font=font)
        text_h = text_box[3] - text_box[1]
        label_top = top - text_h - 2 * line if top - text_h - 2 * line > 0 else top
        draw.rectangle(
            (left, label_top, left + (text_box[2] - text_box[0]) + 2 * line, label_top + text_h + 2 * line), fill=color
        )
        draw.text((left + line, label_top + line - (text_box[1] - top)), caption, fill="white", font=font)
    return canvas
