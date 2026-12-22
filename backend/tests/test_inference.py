import numpy as np
import pytest
from PIL import Image

from app.config import Settings
from app.defect_classes import choose_primary
from app.inference.photo import read_photo
from app.inference.pipeline import InspectionPipeline, is_grayscale
from app.inference.yolo_onnx import YoloOnnx, _Transform, decode_predictions, nms
from app.samples import SAMPLES_DIR, load_manifest
from app.schemas import InspectionResult
from tests.conftest import SECRET

NAMES = {0: "Healthy", 1: "Joint", 2: "SSquats", 3: "Squats"}


def raw_output(rows: list[tuple[float, float, float, float, int, float]], anchors: int = 10) -> np.ndarray:
    """Build a fake YOLOv8 head output (4 + classes, anchors) from (cx, cy, w, h, class, score) rows."""
    raw = np.zeros((4 + len(NAMES), anchors), dtype=np.float32)
    for i, (cx, cy, w, h, cls, score) in enumerate(rows):
        raw[:4, i] = (cx, cy, w, h)
        raw[4 + cls, i] = score
    return raw


def test_nms_keeps_best_of_overlapping_boxes():
    boxes = np.array([[0, 0, 10, 10], [1, 1, 10, 10], [20, 20, 30, 30]], dtype=float)
    scores = np.array([0.9, 0.8, 0.7])
    assert nms(boxes, scores, iou_threshold=0.5).tolist() == [0, 2]


def test_decode_maps_letterboxed_boxes_back_to_the_source_image():
    # A 320x160 image letterboxed into 640x640: scale 2, 160 px of padding top and bottom.
    transform = _Transform(scale_x=2.0, scale_y=2.0, pad_x=0.0, pad_y=160.0)
    raw = raw_output([(320, 320, 100, 50, 3, 0.9), (100, 300, 40, 40, 1, 0.1)])

    detections = decode_predictions(raw, transform, (320, 160), NAMES, conf=0.25, iou=0.45, max_det=10)

    assert len(detections) == 1
    assert detections[0].label == "Squats"
    assert detections[0].box == pytest.approx((135.0, 67.5, 185.0, 92.5))


def test_decode_uses_class_aware_nms():
    raw = raw_output([(50, 50, 20, 20, 1, 0.9), (50, 50, 20, 20, 3, 0.8)])
    detections = decode_predictions(raw, _Transform(1, 1, 0, 0), (640, 640), NAMES, 0.25, 0.45, 10)
    assert sorted(d.label for d in detections) == ["Joint", "Squats"]


def test_choose_primary_prefers_severity_then_confidence():
    detections = [
        {"label": "Healthy", "confidence": 0.99},
        {"label": "Joint", "confidence": 0.95},
        {"label": "Squats", "confidence": 0.30},
        {"label": "Squats", "confidence": 0.60},
    ]
    assert choose_primary(detections) == {"label": "Squats", "confidence": 0.60}
    assert choose_primary([{"label": "Healthy", "confidence": 0.9}]) is None


def test_grayscale_detection():
    assert is_grayscale(Image.new("RGB", (32, 32), (90, 90, 90)))
    assert not is_grayscale(Image.new("RGB", (32, 32), (120, 80, 40)))


class _Session:
    """Captures the tensor YoloOnnx sends to ONNX Runtime."""

    def __init__(self) -> None:
        self.tensor = None

    def run(self, _outputs, feeds):
        self.tensor = next(iter(feeds.values()))
        return [raw_output([])[None]]


def _runner() -> tuple[YoloOnnx, _Session]:
    runner = YoloOnnx.__new__(YoloOnnx)
    session = _Session()
    runner.session, runner.names, runner.input_size, runner.input_name = session, NAMES, (640, 640), "images"
    return runner, session


def test_stretch_with_border_pads_with_gray():
    runner, session = _runner()
    runner.predict(Image.new("RGB", (200, 900), (255, 255, 255)), resize="stretch", border=16)

    tensor = session.tensor[0]
    assert tensor.shape == (3, 640, 640)
    assert tensor[:, 5, 5] == pytest.approx([114 / 255] * 3)
    assert tensor[:, 320, 320] == pytest.approx([1.0] * 3)


def test_letterbox_keeps_aspect_ratio():
    runner, session = _runner()
    _, transform = runner._preprocess(Image.new("RGB", (320, 160)), "letterbox", 0)
    assert (transform.scale_x, transform.pad_x, transform.pad_y) == (2.0, 0.0, 160.0)


SETTINGS = Settings(_env_file=None, jwt_secret=SECRET)
needs_models = pytest.mark.skipif(
    not (SETTINGS.models_dir / "defects.onnx").is_file(), reason="model files not present"
)


@pytest.fixture(scope="module")
def models():
    return InspectionPipeline.from_settings(SETTINGS)


def iou(a, b) -> float:
    width = min(a[2], b[2]) - max(a[0], b[0])
    height = min(a[3], b[3]) - max(a[1], b[1])
    shared = max(0, width) * max(0, height)
    return shared / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - shared)


@needs_models
@pytest.mark.parametrize("sample", load_manifest().values(), ids=lambda sample: sample["id"])
def test_the_models_still_give_the_published_results(models, sample):
    with (SAMPLES_DIR / sample["photo"]).open("rb") as file:
        result = models.analyze(read_photo(file))
    expected = InspectionResult.model_validate(sample["result"])

    assert (result.rail_detection, result.rotated) == (expected.rail_detection, expected.rotated)
    assert (result.rail_box is None) == (expected.rail_box is None)
    if expected.rail_box:
        assert iou(result.rail_box, expected.rail_box) > 0.98
    assert [d.label for d in result.detections] == [d.label for d in expected.detections]
    for found, published in zip(result.detections, expected.detections, strict=True):
        assert found.confidence == pytest.approx(published.confidence, abs=0.02)
        assert iou(found.box, published.box) > 0.98


@needs_models
def test_a_blank_picture_gives_no_defect(models):
    result = models.analyze(Image.new("RGB", (640, 640), (100, 100, 100)))
    assert not [d for d in result.detections if d.label != "Healthy"]
