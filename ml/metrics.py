"""Detection metrics with image-level bootstrap intervals.

Average precision is the area under the precision-recall envelope, interpolated at 101
recall points and zero beyond the highest recall reached. This is what ``model.val()``
computed when the 2025 models were re-scored. Ultralytics has changed the details more than
once (8.3 credited recall that was never reached, 8.4.253 averages instead of integrating),
so the calculation lives here and published scores do not move with the package version.
"""

from dataclasses import dataclass, field

import numpy as np

IOU_THRESHOLDS = np.linspace(0.5, 0.95, 10)
RECALL_POINTS = np.linspace(0, 1, 101)
HEALTHY = "Healthy"
NONE = -1


@dataclass
class ImageResult:
    """Predictions and ground truth of one image, already matched."""

    tp: np.ndarray  # (predictions, IoU thresholds), bool
    conf: np.ndarray
    pred_cls: np.ndarray
    true_cls: np.ndarray
    # The same image at the settings the API serves: matched at IoU 0.5.
    served_tp: np.ndarray
    served_cls: np.ndarray
    # (true class, predicted class) for every instance and every served box, NONE when unmatched.
    pairs: list[tuple[int, int]] = field(default_factory=list)


def box_iou(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    """Pairwise IoU of two sets of x1, y1, x2, y2 boxes, shape (len(a), len(b))."""
    a, b = a.reshape(-1, 4), b.reshape(-1, 4)
    top_left = np.maximum(a[:, None, :2], b[None, :, :2])
    bottom_right = np.minimum(a[:, None, 2:], b[None, :, 2:])
    inter = (bottom_right - top_left).clip(0).prod(2)
    area_a, area_b = (a[:, 2:] - a[:, :2]).prod(1), (b[:, 2:] - b[:, :2]).prod(1)
    return inter / (area_a[:, None] + area_b - inter + 1e-7)


def match_predictions(
    pred_cls: np.ndarray, true_cls: np.ndarray, iou: np.ndarray, thresholds: np.ndarray = IOU_THRESHOLDS
) -> np.ndarray:
    """Same greedy matching as Ultralytics' BaseValidator.match_predictions."""
    correct = np.zeros((len(pred_cls), len(thresholds)), dtype=bool)
    if not len(pred_cls) or not len(true_cls):
        return correct
    iou = iou * (true_cls[:, None] == pred_cls)
    for i, threshold in enumerate(thresholds):
        matches = np.array(np.nonzero(iou >= threshold)).T
        if matches.shape[0]:
            if matches.shape[0] > 1:
                matches = matches[iou[matches[:, 0], matches[:, 1]].argsort()[::-1]]
                matches = matches[np.unique(matches[:, 1], return_index=True)[1]]
                matches = matches[np.unique(matches[:, 0], return_index=True)[1]]
            correct[matches[:, 1].astype(int), i] = True
    return correct


def pair_up(
    true_cls: np.ndarray, pred_cls: np.ndarray, iou: np.ndarray, threshold: float = 0.5
) -> list[tuple[int, int]]:
    """Pair truths with boxes by overlap whatever their class, for the confusion matrix."""
    pairs, free_truths, free_boxes = [], set(range(len(true_cls))), set(range(len(pred_cls)))
    for flat in np.argsort(-iou, axis=None, kind="stable"):
        t, p = divmod(int(flat), len(pred_cls))
        if iou[t, p] < threshold:
            break
        if t in free_truths and p in free_boxes:
            pairs.append((int(true_cls[t]), int(pred_cls[p])))
            free_truths.remove(t)
            free_boxes.remove(p)
    pairs += [(int(true_cls[t]), NONE) for t in sorted(free_truths)]
    pairs += [(NONE, int(pred_cls[p])) for p in sorted(free_boxes)]
    return pairs


def interpolated_ap(tp_cum: np.ndarray, seen_cum: np.ndarray, truths: float) -> float:
    """AP of one class at one IoU threshold from cumulative counts in confidence order."""
    recall = tp_cum / truths
    # Before the first counted prediction, precision is 1 by convention.
    precision = np.divide(tp_cum, seen_cum, out=np.ones_like(tp_cum), where=seen_cum > 0)
    recall = np.concatenate(([0.0], recall, [recall[-1] if len(recall) else 1.0], [1.0]))
    precision = np.concatenate(([1.0], precision, [0.0], [0.0]))
    envelope = np.maximum.accumulate(precision[::-1])[::-1]
    values = np.interp(RECALL_POINTS, recall, envelope)
    return float(((values[1:] + values[:-1]) / 2 * np.diff(RECALL_POINTS)).sum())


def average_precision(results: list[ImageResult], classes: list[int], weights: np.ndarray) -> np.ndarray:
    """AP for every resample, class and IoU threshold.

    ``weights`` has shape (resamples, images): how many times each image was drawn. A row of
    ones gives the ordinary score. A class with no instance in a resample is NaN.
    """
    tp = np.concatenate([r.tp for r in results])
    conf = np.concatenate([r.conf for r in results])
    pred_cls = np.concatenate([r.pred_cls for r in results])
    image = np.repeat(np.arange(len(results)), [len(r.conf) for r in results])
    truths = np.array([[np.count_nonzero(r.true_cls == c) for c in classes] for r in results], dtype=float)
    truth_totals = weights @ truths

    scores = np.full((len(weights), len(classes), tp.shape[1]), np.nan)
    for ci, class_id in enumerate(classes):
        rows = np.flatnonzero(pred_cls == class_id)
        rows = rows[np.argsort(-conf[rows], kind="stable")]
        class_tp, class_image = tp[rows].astype(float), image[rows]
        for wi, weight in enumerate(weights):
            if truth_totals[wi, ci] == 0:
                continue
            row_weight = weight[class_image]
            drawn = row_weight > 0
            row_weight = row_weight[drawn]
            seen_cum = row_weight.cumsum()
            tp_cum = (class_tp[drawn] * row_weight[:, None]).cumsum(0)
            for ti in range(tp.shape[1]):
                scores[wi, ci, ti] = interpolated_ap(tp_cum[:, ti], seen_cum, truth_totals[wi, ci])
    return scores


def served_counts(results: list[ImageResult], classes: list[int]) -> np.ndarray:
    """(images, classes, [true positives, predictions, instances]) at the served threshold."""
    return np.array(
        [
            [
                [
                    np.count_nonzero(r.served_tp & (r.served_cls == c)),
                    np.count_nonzero(r.served_cls == c),
                    np.count_nonzero(r.true_cls == c),
                ]
                for c in classes
            ]
            for r in results
        ],
        dtype=float,
    )


def bootstrap_weights(images: int, resamples: int, seed: int) -> np.ndarray:
    """How often each image is drawn in each resample. Same arguments, same resamples."""
    return np.random.default_rng(seed).multinomial(images, np.full(images, 1 / images), size=resamples).astype(float)


def _ratio(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    return np.divide(a, b, out=np.full_like(a, np.nan), where=b > 0)


def score(results: list[ImageResult], names: dict[int, str], weights: np.ndarray) -> dict[str, np.ndarray]:
    """Every published metric, one value per row of ``weights``, keyed "scope/metric".

    Scopes are "all", "without_healthy" and each class name.
    """
    present = {int(c) for r in results for c in r.true_cls}
    classes = [c for c in sorted(names) if c in present]
    ap = average_precision(results, classes, weights)
    counts = np.einsum("wi,ick->wck", weights, served_counts(results, classes))

    scopes = {"all": list(range(len(classes)))}
    # "Healthy" is one box around the whole image, which is almost free to localise and
    # lifts the average, so the other classes are also reported on their own.
    damage = [i for i, c in enumerate(classes) if names[c] != HEALTHY]
    if 0 < len(damage) < len(classes):
        scopes["without_healthy"] = damage
    scopes |= {names[c]: [i] for i, c in enumerate(classes)}

    out: dict[str, np.ndarray] = {}
    for scope, index in scopes.items():
        tp, predicted, truths = counts[:, index].sum(1).T
        out[f"{scope}/mAP50"] = np.nanmean(ap[:, index, 0], axis=1)
        out[f"{scope}/mAP50_95"] = np.nanmean(ap[:, index].mean(2), axis=1)
        out[f"{scope}/precision"] = _ratio(tp, predicted)
        out[f"{scope}/recall"] = _ratio(tp, truths)
    return out


def interval(samples: np.ndarray) -> list[float]:
    """95% percentile interval."""
    return [round(float(v), 5) for v in np.nanpercentile(samples, [2.5, 97.5])]
