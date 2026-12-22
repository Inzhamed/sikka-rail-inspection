"""Draw the model card figures from the reports in ``results/``. No dataset photo is used.

Example:
    python plot_results.py
"""

import argparse
import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from matplotlib.colors import LinearSegmentedColormap  # noqa: E402

INK, MUTED, GRID = "#191919", "#666666", "#e4e4e4"
REPORTS = (
    ("test-dedup.json", "Deployed model, original test split without copies", "#257de0", "o"),
    ("strict-test.json", "Strict split, model retrained without those blocks", "#f47230", "D"),
)
CLASSES = {"Healthy": "Healthy rail", "Joint": "Rail joint", "SSquats": "Squat cluster", "Squats": "Squat"}
BLUES = LinearSegmentedColormap.from_list("blues", ["#ffffff", "#cce3fd", "#6aabf1", "#2370cd", "#0e3d7e"])


def style(axes: plt.Axes) -> None:
    for side in axes.spines.values():
        side.set_visible(False)
    axes.tick_params(length=0, colors=INK, labelsize=9)


def plot_scores(reports: list[dict], target: Path) -> None:
    rows = [("All classes", lambda r: r), ("Without Healthy", lambda r: r["without_healthy"])]
    rows += [(shown, lambda r, name=name: r["per_class"][name]) for name, shown in CLASSES.items()]
    figure, panels = plt.subplots(1, 2, figsize=(10, 4.6), sharey=True)
    for axes, metric, title in zip(panels, ("mAP50", "mAP50_95"), ("mAP50", "mAP50-95"), strict=True):
        style(axes)
        for (_, label, color, marker), report, shift in zip(REPORTS, reports, (-0.17, 0.17), strict=True):
            for y, (_, pick) in enumerate(rows):
                row = pick(report)
                low, high = row[f"{metric}_interval"]
                axes.plot([low, high], [y + shift] * 2, color=color, linewidth=2, solid_capstyle="round")
                axes.plot(
                    row[metric], y + shift, marker, color=color, markersize=8, markeredgecolor="white",
                    label=label if y == 0 else None,
                )  # fmt: skip
                axes.annotate(
                    f"{row[metric]:.3f}", (low, y + shift), xytext=(-6, 0), textcoords="offset points",
                    ha="right", va="center", fontsize=8, color=MUTED,
                )  # fmt: skip
        axes.set_xlim(0, 1.02)
        axes.xaxis.grid(True, color=GRID, linewidth=0.8)
        axes.set_axisbelow(True)
        axes.set_title(title, loc="left", fontsize=11, color=INK)
        axes.axhline(1.5, color=GRID, linewidth=0.8)
    panels[0].set_yticks(range(len(rows)), [name for name, _ in rows])
    panels[0].invert_yaxis()
    handles, labels = panels[0].get_legend_handles_labels()
    figure.legend(handles, labels, loc="lower center", ncols=2, frameon=False, fontsize=9, labelcolor=INK)
    figure.tight_layout(rect=(0, 0.07, 1, 1))
    figure.savefig(target, dpi=160, facecolor="white")


def plot_confusion(reports: list[dict], target: Path) -> None:
    figure, panels = plt.subplots(1, 2, figsize=(11, 4.9), sharey=True)
    truths, predictions = [*CLASSES, "no label"], [*CLASSES, "missed"]
    for axes, (_, label, _, _), report in zip(panels, REPORTS, reports, strict=True):
        table = report["confusion_at_0.25"]
        counts = np.array([[table[t].get(p, 0) for p in predictions] for t in truths])
        totals = np.maximum(counts.sum(axis=1, keepdims=True), 1)
        # The last row has no fixed total (extra boxes), so it is left unshaded.
        shares = counts / totals * (np.arange(len(truths)) < len(CLASSES))[:, None]
        axes.imshow(shares, cmap=BLUES, vmin=0, vmax=1, aspect="auto")
        for (y, x), count in np.ndenumerate(counts):
            if count:
                ink = "white" if shares[y, x] > 0.5 else INK
                axes.text(x, y, str(count), ha="center", va="center", fontsize=11, color=ink)
        style(axes)
        axes.set_xticks(range(len(predictions)), [*CLASSES.values(), "Missed"], fontsize=8.5)
        axes.set_yticks(range(len(truths)), [*CLASSES.values(), "Nothing labelled"])
        axes.set_xticks(np.arange(0.5, len(predictions) - 1), minor=True)
        axes.set_yticks(np.arange(0.5, len(truths) - 1), minor=True)
        axes.grid(which="minor", color=GRID, linewidth=1)
        axes.tick_params(which="minor", length=0)
        axes.set_xlabel("Predicted by the model", fontsize=9, color=MUTED)
        axes.set_title(f"{label}\n{report['images']} photos", loc="left", fontsize=10, color=INK)
    panels[0].set_ylabel("Labelled as", fontsize=9, color=MUTED)
    figure.tight_layout()
    figure.savefig(target, dpi=160, facecolor="white")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--results", type=Path, default=Path("results"))
    parser.add_argument("--out", type=Path, default=Path("../docs/model"))
    args = parser.parse_args()
    reports = [json.loads((args.results / name).read_text(encoding="utf-8")) for name, *_ in REPORTS]
    plot_scores(reports, args.out / "scores.png")
    plot_confusion(reports, args.out / "confusion-matrix.png")
    print(f"Wrote scores.png and confusion-matrix.png to {args.out}")


if __name__ == "__main__":
    main()
