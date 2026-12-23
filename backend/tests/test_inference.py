import numpy as np
import pytest
from PIL import Image

from app.config import Settings
from app.defect_classes import choose_primary
from app.inference.photo import read_photo
from app.inference.pipeline import InspectionPipeline
from app.inference.yolo_onnx import Detection, YoloOnnx, _Transform, decode_predictions, nms
from app.samples import SAMPLES_DIR, load_manifest
from app.schemas import InspectionResult
from tests.conftest import SECRET

SETTINGS = Settings(_env_file=None, jwt_secret=SECRET)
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


class _Rails:
    """Finds a rail across the middle of the photo, or none."""

    def __init__(self, finds: bool) -> None:
        self.finds, self.calls = finds, 0

    def predict(self, photo, **_options):
        self.calls += 1
        return [Detection(0, "rail", 0.8, (0, 40, photo.width, 60))] if self.finds else []


class _Defects:
    """Names damage in anything, and recognises a rail surface in pictures of the given sizes."""

    def __init__(self, rail_sizes: set[tuple[int, int]]) -> None:
        self.rail_sizes, self.seen = rail_sizes, []

    def predict_and_check(self, picture, **_options):
        self.seen.append(picture.size)
        return [Detection(3, "Squats", 0.9, (0, 0, *picture.size))], picture.size in self.rail_sizes


CAST = (1.08, 1, 0.92)  # a little more red and less blue
WHOLE, CROP = (100, 200), (32, 200)  # a 200x100 photo and its rail strip, both turned upright


@pytest.mark.parametrize(
    ("mode", "looks_like_rail", "finds_rail", "used", "found"),
    [
        ("auto", {WHOLE, CROP}, True, "skipped", 1),
        ("auto", {CROP}, True, "cropped", 1),
        ("auto", set(), True, "no_rail", 0),
        ("auto", set(), False, "no_rail", 0),
        # The person decides: the check does not overrule them.
        ("always", set(), True, "cropped", 1),
        ("always", set(), False, "not_found", 1),
        ("never", set(), True, "skipped", 1),
    ],
)
def test_which_view_of_the_photo_is_used(mode, looks_like_rail, finds_rail, used, found):
    rails, defects = _Rails(finds_rail), _Defects(looks_like_rail)
    result = InspectionPipeline(rails, defects, SETTINGS).analyze(Image.new("RGB", (200, 100)), mode)

    assert (result.rail_detection, len(result.detections)) == (used, found)
    assert (result.rail_box is not None) == (used == "cropped")
    assert defects.seen[-1] == (CROP if finds_rail and used != "skipped" else WHOLE)
    assert rails.calls == (used != "skipped")
    if used == "cropped":
        assert result.detections[0].box == result.rail_box


def test_the_quality_is_that_of_the_view_that_was_used():
    """A bright sky above a dark rail does not make the rail easier to see."""
    photo = Image.new("RGB", (200, 100), (230, 230, 230))
    photo.paste((20, 20, 20), (0, 25, 200, 75))
    pipeline = InspectionPipeline(_Rails(True), _Defects({CROP}), SETTINGS)
    assert pipeline.analyze(photo, "auto").photo_problems == ["dark"]
    assert pipeline.analyze(photo, "never").photo_problems == []


def test_a_photo_without_a_rail_is_judged_whole():
    result = InspectionPipeline(_Rails(True), _Defects(set()), SETTINGS).analyze(Image.new("RGB", (200, 100)))
    assert (result.rail_detection, result.photo_problems) == ("no_rail", ["dark"])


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
    assert result.photo_problems == expected.photo_problems == []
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
    assert (result.rail_detection, result.detections) == ("no_rail", [])


@needs_models
@pytest.mark.parametrize("sample", ["squats-1", "ssquats-1", "joint-1", "healthy-1"])
def test_a_colour_camera_gives_the_same_answer_as_a_grayscale_one(models, sample):
    """A slight colour cast used to send close-ups through the rail crop, which hid damage."""
    photo = Image.open(SAMPLES_DIR / load_manifest()[sample]["photo"]).convert("RGB")
    tinted = Image.merge("RGB", [band.point(lambda v, k=k: v * k) for band, k in zip(photo.split(), CAST, strict=True)])
    before, after = models.analyze(photo), models.analyze(tinted)
    assert after.rail_detection == "skipped"
    assert [d.label for d in after.detections] == [d.label for d in before.detections]


@needs_models
def test_the_stones_beside_the_rail_are_not_inspected(models):
    field = Image.open(SAMPLES_DIR / load_manifest()["field-1"]["photo"]).convert("RGB")
    stones = field.crop((0, int(field.height * 0.72), int(field.width * 0.4), field.height))
    assert models.analyze(stones).rail_detection == "no_rail"
    # The person can still ask for an answer.
    assert models.analyze(stones, "never").rail_detection == "skipped"


def test_a_model_without_the_rail_check_is_refused_at_startup(tmp_path, monkeypatch):
    for name in ("rails.onnx", "defects.onnx"):
        (tmp_path / name).touch()
    monkeypatch.setattr(
        YoloOnnx, "__init__", lambda self, *_args, **_options: setattr(self, "checks_rail_surface", False)
    )
    with pytest.raises(ValueError, match="fit_rail_check"):
        InspectionPipeline.from_settings(SETTINGS.model_copy(update={"models_dir": tmp_path}))
