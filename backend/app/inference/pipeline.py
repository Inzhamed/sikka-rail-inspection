"""Two-stage inspection pipeline: find the rail, then look for defects on it."""

from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Literal

import numpy as np
from PIL import Image, ImageOps

from app.config import Settings
from app.inference.geometry import FractionBox, crop_to_photo, expand, to_fractions
from app.inference.yolo_onnx import YoloOnnx

RailCropMode = Literal["auto", "always", "never"]
RailDetection = Literal["cropped", "not_found", "skipped"]


@dataclass
class FoundObject:
    label: str
    confidence: float
    box: FractionBox


@dataclass
class AnalysisResult:
    """All boxes are fractions of the photo that was analysed."""

    detections: list[FoundObject]
    rail_detection: RailDetection
    rail_confidence: float | None
    rail_box: FractionBox | None
    rotated: bool
    rail_ms: float
    defects_ms: float

    def to_document(self) -> dict:
        """The fields shared by the ``analyses`` and ``defects`` collections."""
        return {
            "detections": [{"label": d.label, "confidence": d.confidence, "box": list(d.box)} for d in self.detections],
            "rail_detection": self.rail_detection,
            "rail_confidence": self.rail_confidence,
            "rail_box": list(self.rail_box) if self.rail_box else None,
            "rotated": self.rotated,
        }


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
        options = {"threads": settings.onnx_threads, "memory_arena": settings.onnx_memory_arena}
        return cls(YoloOnnx(rail_path, **options), YoloOnnx(defect_path, **options), settings)

    def analyze(self, photo: Image.Image, rail_crop: RailCropMode = "auto") -> AnalysisResult:
        """Inspect one RGB photo.

        ``rail_crop="auto"`` crops colour photos to the rail first, and sends grayscale
        images straight to the defect model: grayscale images are already rail-head
        close-ups like the training data, and the rail model (trained on colour
        side-view photos) crops them badly.
        """
        started = time.perf_counter()

        rail = None
        if rail_crop == "always" or (rail_crop == "auto" and not is_grayscale(photo)):
            # Stage 1: locate the rail so the defect model only sees the rail head.
            rails = self.rail_model.predict(
                photo, conf=self.settings.rail_confidence, iou=self.settings.nms_iou, resize="letterbox", max_det=5
            )
            rail = max(rails, key=lambda d: d.confidence) if rails else None
            rail_detection: RailDetection = "cropped" if rail else "not_found"
        else:
            rail_detection = "skipped"
        rail_done = time.perf_counter()

        crop_box = expand(rail.box, photo.size) if rail else (0, 0, *photo.size)
        crop = photo.crop(crop_box) if rail else photo

        # The training images show the rail running vertically, so turn landscape crops upright.
        rotated = crop.width > crop.height
        if rotated:
            crop = crop.transpose(Image.Transpose.ROTATE_270)

        # Stage 2: the defect model was trained on grayscale images only.
        found = self.defect_model.predict(
            ImageOps.grayscale(crop).convert("RGB"),
            conf=self.settings.defect_confidence,
            iou=self.settings.nms_iou,
            resize="stretch",
            border=self.settings.defect_border_px,
        )
        defects_done = time.perf_counter()

        return AnalysisResult(
            detections=[
                FoundObject(
                    d.label,
                    round(d.confidence, 4),
                    to_fractions(crop_to_photo(d.box, crop_box, rotated), photo.size),
                )
                for d in sorted(found, key=lambda d: d.confidence, reverse=True)
            ],
            rail_detection=rail_detection,
            rail_confidence=round(rail.confidence, 4) if rail else None,
            rail_box=to_fractions(crop_box, photo.size) if rail else None,
            rotated=rotated,
            rail_ms=round((rail_done - started) * 1000, 1),
            defects_ms=round((defects_done - rail_done) * 1000, 1),
        )


def is_grayscale(image: Image.Image, tolerance: float = 3.0) -> bool:
    """True when the colour channels are (almost) identical, e.g. an inspection-camera frame."""
    small = np.asarray(image.convert("RGB").resize((64, 64)), dtype=np.int16)
    spread = small.max(axis=2) - small.min(axis=2)
    return float(spread.mean()) < tolerance
