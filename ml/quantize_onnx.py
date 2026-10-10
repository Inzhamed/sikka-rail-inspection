"""Statically quantize an exported YOLO ONNX model to INT8 (QDQ format).

Calibration uses training images only, preprocessed exactly like the backend does,
so the test split stays untouched for evaluation. Used for the YOLOv8m experiment
(see ml/README.md); the deployed YOLOv8n is small enough in FP32.

Example:
    python quantize_onnx.py --onnx weights/defects-yolov8m.onnx \
        --calibration ../../PFC2/data/train/images --out weights/defects-yolov8m.int8.onnx
"""

import argparse
import random
import sys
from pathlib import Path

import numpy as np
from onnxruntime.quantization import (
    CalibrationDataReader,
    CalibrationMethod,
    QuantFormat,
    QuantType,
    quantize_static,
)
from onnxruntime.quantization.shape_inference import quant_pre_process
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.inference.yolo_onnx import YoloOnnx  # noqa: E402


class ImageReader(CalibrationDataReader):
    def __init__(self, runner: YoloOnnx, paths: list[Path], resize: str, border: int) -> None:
        self._batches = iter({runner.input_name: runner._preprocess(Image.open(p), resize, border)[0]} for p in paths)

    def get_next(self) -> dict[str, np.ndarray] | None:
        return next(self._batches, None)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--onnx", type=Path, required=True)
    parser.add_argument("--calibration", type=Path, required=True, help="Folder of calibration images")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--samples", type=int, default=300)
    parser.add_argument("--resize", default="stretch")
    parser.add_argument("--border", type=int, default=16)
    args = parser.parse_args()

    images = sorted(p for p in args.calibration.iterdir() if p.suffix.lower() in {".jpg", ".jpeg", ".png"})
    random.Random(0).shuffle(images)
    runner = YoloOnnx(args.onnx)

    prepared = args.out.with_suffix(".prep.onnx")
    quant_pre_process(str(args.onnx), str(prepared))

    # The detection head (box decoding, concat) is sensitive to rounding; keep it in float.
    head_nodes = [node.name for node in __import__("onnx").load(str(prepared)).graph.node if "/model.22/" in node.name]

    quantize_static(
        str(prepared),
        str(args.out),
        ImageReader(runner, images[: args.samples], args.resize, args.border),
        quant_format=QuantFormat.QDQ,
        activation_type=QuantType.QUInt8,
        weight_type=QuantType.QInt8,
        per_channel=True,
        calibrate_method=CalibrationMethod.MinMax,
        nodes_to_exclude=head_nodes,
    )
    prepared.unlink(missing_ok=True)

    # Keep the Ultralytics metadata (class names, input size) on the quantized model.
    import onnx

    source, target = onnx.load(str(args.onnx)), onnx.load(str(args.out))
    del target.metadata_props[:]
    target.metadata_props.extend(source.metadata_props)
    onnx.save(target, str(args.out))
    print(
        f"{args.onnx} ({args.onnx.stat().st_size / 1e6:.1f} MB) -> {args.out} ({args.out.stat().st_size / 1e6:.1f} MB)"
    )


if __name__ == "__main__":
    main()
