import numpy as np
import pytest
from metrics import (
    IOU_THRESHOLDS,
    NONE,
    ImageResult,
    average_precision,
    bootstrap_weights,
    box_iou,
    interval,
    match_predictions,
    pair_up,
    score,
)

NAMES = {0: "Healthy", 1: "Joint"}


def image(pred: list[tuple[int, float, bool]], true: list[int]) -> ImageResult:
    """Predictions as (class, confidence, correct at every IoU)."""
    classes = np.array([p[0] for p in pred], dtype=int)
    conf = np.array([p[1] for p in pred])
    correct = np.array([p[2] for p in pred], dtype=bool)
    served = conf >= 0.25
    return ImageResult(
        tp=np.repeat(correct[:, None], len(IOU_THRESHOLDS), axis=1),
        conf=conf,
        pred_cls=classes,
        true_cls=np.array(true, dtype=int),
        served_tp=correct[served],
        served_cls=classes[served],
    )


def test_iou_and_matching():
    truth = np.array([[0, 0, 10, 10], [20, 20, 30, 30]], dtype=float)
    found = np.array([[0, 0, 10, 10], [0, 0, 10, 9], [20, 20, 30, 25]], dtype=float)
    iou = box_iou(truth, found)
    assert iou[0, 1] == pytest.approx(0.9)
    correct = match_predictions(np.array([1, 1, 0]), np.array([1, 1]), iou)
    assert correct[0].all()  # best overlap wins the first truth
    assert not correct[1].any()  # second box on the same truth is a false positive
    assert not correct[2].any()  # wrong class


def test_pairs_ignore_class_and_list_what_is_left_over():
    iou = np.array([[0.9, 0.0, 0.6], [0.0, 0.3, 0.0]])
    pairs = pair_up(np.array([3, 1]), np.array([0, 1, 3]), iou)
    assert sorted(pairs) == sorted([(3, 0), (1, NONE), (NONE, 1), (NONE, 3)])
    assert pair_up(np.array([2]), np.zeros(0, int), np.zeros((1, 0))) == [(2, NONE)]


def test_perfect_detector_scores_0_995():
    results = [image([(1, 0.9, True)], [1]) for _ in range(5)]
    # 101-point interpolation tops out at 0.995, the ceiling Ultralytics reports too.
    assert average_precision(results, [1], np.ones((1, 5)))[0, 0, 0] == pytest.approx(0.995)


def test_weight_matches_physically_removing_images():
    rng = np.random.default_rng(1)
    results = [
        image([(1, float(rng.random()), bool(rng.random() < 0.7)) for _ in range(3)], [1, 1, 1]) for _ in range(12)
    ]
    keep = rng.random(12) < 0.6
    weighted = average_precision(results, [1], keep.astype(float)[None])
    removed = average_precision([r for r, k in zip(results, keep, strict=True) if k], [1], np.ones((1, keep.sum())))
    np.testing.assert_allclose(weighted, removed)


def test_served_precision_and_recall():
    results = [
        image([(1, 0.9, True), (1, 0.5, False), (1, 0.1, True)], [1, 1]),
        image([(0, 0.9, True)], [0]),
    ]
    point = score(results, NAMES, np.ones((1, 2)))
    assert point["Joint/precision"][0] == pytest.approx(0.5)
    assert point["Joint/recall"][0] == pytest.approx(0.5)
    assert point["all/recall"][0] == pytest.approx(2 / 3)
    assert point["without_healthy/mAP50"][0] == point["Joint/mAP50"][0]


def test_bootstrap_is_seeded_and_brackets_the_score():
    results = [image([(1, 0.9 - i / 100, i % 4 != 0)], [1]) for i in range(40)]
    weights = bootstrap_weights(40, 300, seed=0)
    assert (weights.sum(1) == 40).all()
    np.testing.assert_array_equal(weights, bootstrap_weights(40, 300, seed=0))
    low, high = interval(score(results, NAMES, weights)["Joint/recall"])
    assert low < 0.75 < high
