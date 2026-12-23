"""Minimal YOLOv8 detector running on ONNX Runtime.

The models are trained with Ultralytics and exported with ``ml/export_onnx.py``.
Serving them through ONNX Runtime keeps PyTorch out of the backend image, which
is what makes the API small enough for free CPU hosting.
"""

from __future__ import annotations

import ast
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

import numpy as np
import onnxruntime as ort
from PIL import Image

ResizeMode = Literal["letterbox", "stretch"]

# Offset used to run class-aware NMS in a single pass (same trick as Ultralytics).
_CLASS_OFFSET = 7680.0
_LETTERBOX_FILL = (114, 114, 114)
# Second output of the defect model, written by ml/fit_rail_check.py: above 0, the picture looks
# like the surface of a rail.
RAIL_SURFACE = "rail_surface"


@dataclass(frozen=True)
class Detection:
    class_id: int
    label: str
    confidence: float
    box: tuple[float, float, float, float]  # x1, y1, x2, y2 in source-image pixels


@dataclass(frozen=True)
class _Transform:
    scale_x: float
    scale_y: float
    pad_x: float
    pad_y: float


class YoloOnnx:
    def __init__(
        self, path: Path, providers: list[str] | None = None, threads: int = 0, memory_arena: bool = True
    ) -> None:
        """``threads=0`` uses every core. Threads and arena change speed and memory, not results."""
        options = ort.SessionOptions()
        options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        options.intra_op_num_threads = threads
        options.enable_cpu_mem_arena = memory_arena
        # Idle worker threads would otherwise busy-wait, which a small shared CPU cannot afford.
        options.add_session_config_entry("session.intra_op.allow_spinning", "0")
        self.session = ort.InferenceSession(str(path), options, providers=providers or ["CPUExecutionProvider"])
        metadata = self.session.get_modelmeta().custom_metadata_map
        self.names: dict[int, str] = ast.literal_eval(metadata["names"])
        height, width = ast.literal_eval(metadata.get("imgsz", "[640, 640]"))
        self.input_size = (int(width), int(height))
        self.input_name = self.session.get_inputs()[0].name
        self.checks_rail_surface = RAIL_SURFACE in [output.name for output in self.session.get_outputs()]

    def predict(
        self,
        image: Image.Image,
        conf: float = 0.25,
        iou: float = 0.45,
        resize: ResizeMode = "letterbox",
        border: int = 0,
        max_det: int = 100,
    ) -> list[Detection]:
        """Detect objects in ``image``.

        ``resize="stretch"`` ignores the aspect ratio, like the Roboflow export the
        defect model was trained on. ``border`` keeps that many pixels of gray
        padding around the image inside the model canvas; see ml/README.md for
        why it measurably helps the defect model.
        """
        return self._run(image, conf, iou, resize, border, max_det)[0]

    def predict_and_check(
        self, image: Image.Image, conf: float, iou: float, border: int
    ) -> tuple[list[Detection], bool]:
        """Detect objects, and say whether the picture is a rail surface at all (defect model only)."""
        found, others = self._run(image, conf, iou, "stretch", border, 100)
        return found, float(others[0].item()) > 0

    def _run(
        self, image: Image.Image, conf: float, iou: float, resize: ResizeMode, border: int, max_det: int
    ) -> tuple[list[Detection], list[np.ndarray]]:
        tensor, transform = self._preprocess(image, resize, border)
        output, *others = self.session.run(None, {self.input_name: tensor})
        return decode_predictions(output[0], transform, image.size, self.names, conf, iou, max_det), others

    def _preprocess(self, image: Image.Image, resize: ResizeMode, border: int) -> tuple[np.ndarray, _Transform]:
        rgb = image.convert("RGB")
        src_w, src_h = rgb.size
        dst_w, dst_h = self.input_size
        area_w, area_h = dst_w - 2 * border, dst_h - 2 * border

        if resize == "stretch":
            new_w, new_h = area_w, area_h
            scale_x, scale_y = area_w / src_w, area_h / src_h
        else:
            ratio = min(area_w / src_w, area_h / src_h)
            new_w, new_h = max(1, round(src_w * ratio)), max(1, round(src_h * ratio))
            scale_x = scale_y = ratio
        pad_x = int(round((dst_w - new_w) / 2 - 0.1))
        pad_y = int(round((dst_h - new_h) / 2 - 0.1))

        if (new_w, new_h) == (dst_w, dst_h):
            canvas = rgb.resize((dst_w, dst_h), Image.Resampling.BILINEAR)
        else:
            canvas = Image.new("RGB", (dst_w, dst_h), _LETTERBOX_FILL)
            canvas.paste(rgb.resize((new_w, new_h), Image.Resampling.BILINEAR), (pad_x, pad_y))

        array = np.asarray(canvas, dtype=np.float32) / 255.0
        transform = _Transform(scale_x, scale_y, float(pad_x), float(pad_y))
        return np.ascontiguousarray(array.transpose(2, 0, 1)[None]), transform


def decode_predictions(
    raw: np.ndarray,
    transform: _Transform,
    source_size: tuple[int, int],
    names: dict[int, str],
    conf: float,
    iou: float,
    max_det: int,
) -> list[Detection]:
    """Turn a raw YOLOv8 head output of shape (4 + classes, anchors) into detections."""
    predictions = raw.T
    class_scores = predictions[:, 4:]
    class_ids = class_scores.argmax(axis=1)
    scores = class_scores[np.arange(len(predictions)), class_ids]

    keep = scores >= conf
    if not keep.any():
        return []
    centers, scores, class_ids = predictions[keep, :4], scores[keep], class_ids[keep]

    boxes = np.empty_like(centers)
    boxes[:, 0] = centers[:, 0] - centers[:, 2] / 2
    boxes[:, 1] = centers[:, 1] - centers[:, 3] / 2
    boxes[:, 2] = centers[:, 0] + centers[:, 2] / 2
    boxes[:, 3] = centers[:, 1] + centers[:, 3] / 2

    selected = nms(boxes + class_ids[:, None] * _CLASS_OFFSET, scores, iou)[:max_det]

    boxes = boxes[selected]
    boxes[:, [0, 2]] = (boxes[:, [0, 2]] - transform.pad_x) / transform.scale_x
    boxes[:, [1, 3]] = (boxes[:, [1, 3]] - transform.pad_y) / transform.scale_y
    width, height = source_size
    boxes[:, [0, 2]] = boxes[:, [0, 2]].clip(0, width)
    boxes[:, [1, 3]] = boxes[:, [1, 3]].clip(0, height)

    return [
        Detection(int(c), names.get(int(c), str(c)), float(s), tuple(float(v) for v in b))
        for c, s, b in zip(class_ids[selected], scores[selected], boxes, strict=True)
    ]


def nms(boxes: np.ndarray, scores: np.ndarray, iou_threshold: float) -> np.ndarray:
    """Greedy non-maximum suppression; returns kept indices sorted by score."""
    order = scores.argsort()[::-1]
    areas = (boxes[:, 2] - boxes[:, 0]).clip(0) * (boxes[:, 3] - boxes[:, 1]).clip(0)
    keep: list[int] = []
    while order.size:
        best, rest = order[0], order[1:]
        keep.append(int(best))
        if not rest.size:
            break
        inter_w = (np.minimum(boxes[best, 2], boxes[rest, 2]) - np.maximum(boxes[best, 0], boxes[rest, 0])).clip(0)
        inter_h = (np.minimum(boxes[best, 3], boxes[rest, 3]) - np.maximum(boxes[best, 1], boxes[rest, 1])).clip(0)
        inter = inter_w * inter_h
        overlap = inter / (areas[best] + areas[rest] - inter + 1e-9)
        order = rest[overlap <= iou_threshold]
    return np.array(keep, dtype=int)
