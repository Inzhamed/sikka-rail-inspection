"""Two-stage inspection pipeline: find the rail, then look for defects on it."""

from __future__ import annotations

import time
from dataclasses import dataclass
from typing import TYPE_CHECKING, Literal

from PIL import Image, ImageOps

from app.inference.geometry import FractionBox, crop_to_photo, expand, to_fractions
from app.inference.quality import PhotoProblem, find_problems
from app.inference.yolo_onnx import Detection, YoloOnnx

if TYPE_CHECKING:  # ml/ uses this module without the backend's packages
    from app.config import Settings

RailCropMode = Literal["auto", "always", "never"]
# "no_rail": nothing in the photo looks like a rail surface, so it was not inspected.
RailDetection = Literal["cropped", "not_found", "skipped", "no_rail"]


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
    photo_problems: list[PhotoProblem]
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
            "photo_problems": self.photo_problems,
        }


@dataclass
class View:
    """What the defect model saw: the photo, or the part of it in ``crop_box``."""

    found: list[Detection]
    crop_box: tuple[int, int, int, int] | None
    rotated: bool
    is_rail_surface: bool
    picture: Image.Image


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
        defect_model = YoloOnnx(defect_path, **options)
        if not defect_model.checks_rail_surface:
            raise ValueError(f"{defect_path.name} cannot recognise a rail surface: run ml/fit_rail_check.py on it")
        return cls(YoloOnnx(rail_path, **options), defect_model, settings)

    def analyze(self, photo: Image.Image, rail_crop: RailCropMode = "auto") -> AnalysisResult:
        """Inspect one RGB photo.

        ``rail_crop="auto"`` uses a photo whole when it already is a close-up of a rail surface, and
        otherwise crops it to the rail. When neither looks like a rail surface it reports no
        detections: the defect model only knows rails, and would name damage in any picture.
        ``"always"`` and ``"never"`` leave that judgement to the person who chose them.
        """
        started = time.perf_counter()
        rail_ms = 0.0
        view = self._look(photo, None) if rail_crop != "always" else None
        rail, rail_detection = None, "skipped"

        if rail_crop == "always" or (rail_crop == "auto" and not view.is_rail_surface):
            rail_started = time.perf_counter()
            rails = self.rail_model.predict(
                photo, conf=self.settings.rail_confidence, iou=self.settings.nms_iou, resize="letterbox", max_det=5
            )
            rail_ms = (time.perf_counter() - rail_started) * 1000
            rail = max(rails, key=lambda d: d.confidence) if rails else None
            crop_box = expand(rail.box, photo.size) if rail else None
            view = self._look(photo, crop_box) if rail or view is None else view
            rail_detection = "cropped" if rail else "not_found"
            if rail_crop == "auto" and not (rail and view.is_rail_surface):
                # A blurred or dark photo is one of the reasons for not recognising the rail in it.
                whole, _ = upright_grayscale(photo)
                view, rail, rail_detection = View([], None, False, False, whole), None, "no_rail"

        return AnalysisResult(
            detections=[
                FoundObject(
                    d.label,
                    round(d.confidence, 4),
                    to_fractions(crop_to_photo(d.box, view.crop_box or (0, 0, *photo.size), view.rotated), photo.size),
                )
                for d in sorted(view.found, key=lambda d: d.confidence, reverse=True)
            ],
            rail_detection=rail_detection,
            rail_confidence=round(rail.confidence, 4) if rail else None,
            rail_box=to_fractions(view.crop_box, photo.size) if rail else None,
            rotated=view.rotated,
            photo_problems=find_problems(view.picture),
            rail_ms=round(rail_ms, 1),
            defects_ms=round((time.perf_counter() - started) * 1000 - rail_ms, 1),
        )

    def _look(self, photo: Image.Image, crop_box: tuple[int, int, int, int] | None) -> View:
        """Run the defect model on the whole photo, or on a part of it."""
        picture, rotated = upright_grayscale(photo.crop(crop_box) if crop_box else photo)
        found, is_rail_surface = self.defect_model.predict_and_check(
            picture,
            conf=self.settings.defect_confidence,
            iou=self.settings.nms_iou,
            border=self.settings.defect_border_px,
        )
        return View(found, crop_box, rotated, is_rail_surface, picture)


def upright_grayscale(picture: Image.Image) -> tuple[Image.Image, bool]:
    """The training images are grayscale and show the rail running vertically, so turn landscape ones upright."""
    rotated = picture.width > picture.height
    if rotated:
        picture = picture.transpose(Image.Transpose.ROTATE_270)
    return ImageOps.grayscale(picture).convert("RGB"), rotated
