"""Time the defect model the way the API runs it, with one thread and with every core.

Other programs slow the timing down, so the whole set is timed several times and the quietest
pass (lowest median) is reported. The medians of every pass are kept next to it.

Example:
    python measure_latency.py --onnx ../backend/models/defects.onnx --images ../../PFC2/data/test/images
"""

import argparse
import json
import platform
import sys
import time
from pathlib import Path

import numpy as np
from evaluate_backend_runner import SERVED_CONFIDENCE, SERVED_NMS_IOU, YoloOnnx
from PIL import Image

WARM_UP = 10


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--onnx", type=Path, required=True)
    parser.add_argument("--images", type=Path, required=True)
    parser.add_argument("--border", type=int, default=32)
    parser.add_argument("--count", type=int, default=100)
    parser.add_argument("--passes", type=int, default=5)
    parser.add_argument("--out", type=Path, default=Path("results/latency.json"))
    args = parser.parse_args()

    paths = sorted(p for p in args.images.iterdir() if p.is_file())[: args.count + WARM_UP]
    images = [Image.open(p).convert("RGB") for p in paths]
    report = {
        "onnx": args.onnx.name,
        "scope": "defect model only: resize, inference, box decoding",
        "machine": platform.processor(),
        "python": sys.version.split()[0],
        "images": len(images) - WARM_UP,
        "ms_per_image": {},
    }
    for label, threads, arena in (("api_one_thread", 1, False), ("all_cores", 0, True)):
        runner = YoloOnnx(args.onnx, threads=threads, memory_arena=arena)
        passes = []
        for _ in range(args.passes):
            timings = []
            for image in images:
                start = time.perf_counter()
                runner.predict(image, conf=SERVED_CONFIDENCE, iou=SERVED_NMS_IOU, resize="stretch", border=args.border)
                timings.append((time.perf_counter() - start) * 1000)
            passes.append([round(float(v), 1) for v in np.percentile(timings[WARM_UP:], [50, 95])])
        median, p95 = min(passes)
        report["ms_per_image"][label] = {"median": median, "p95": p95, "median_of_each_pass": [p[0] for p in passes]}
    args.out.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
