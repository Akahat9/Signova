"""Export Signova PyTorch sequence checkpoints (.pt) to ONNX (.onnx) sidecars.

Usage:
    python Models/export_onnx.py
    python Models/export_onnx.py --tasks mixed isl asl_primary alphabet
"""

import argparse
import json
from pathlib import Path
import sys

import torch

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from Models.predict import DEFAULT_MODEL_REGISTRY_PATH, SequenceSignPredictor  # noqa: E402


def export_checkpoint_to_onnx(checkpoint_path: Path, opset: int = 17) -> Path:
    predictor = SequenceSignPredictor(model_path=checkpoint_path, name=checkpoint_path.stem)
    if not predictor.available():
        raise RuntimeError(f"Could not load checkpoint: {checkpoint_path}")

    model = predictor.model.to("cpu").eval()
    onnx_path = checkpoint_path.with_suffix(".onnx")
    dummy = torch.zeros((1, predictor.sequence_length, predictor.feature_size), dtype=torch.float32)

    torch.onnx.export(
        model,
        dummy,
        str(onnx_path),
        export_params=True,
        opset_version=opset,
        do_constant_folding=True,
        input_names=["landmarks"],
        output_names=["logits"],
        dynamic_axes={"landmarks": {0: "batch_size"}, "logits": {0: "batch_size"}},
    )
    return onnx_path


def main():
    parser = argparse.ArgumentParser(description="Export active Signova sequence checkpoints to ONNX.")
    parser.add_argument("--tasks", nargs="*", default=None, help="Registry tasks to export (default: all active).")
    parser.add_argument("--opset", type=int, default=17, help="ONNX opset version.")
    args = parser.parse_args()

    registry = json.loads(DEFAULT_MODEL_REGISTRY_PATH.read_text(encoding="utf-8"))
    tasks = registry.get("tasks", {})
    selected = args.tasks or list(tasks.keys())

    for task in selected:
        config = tasks.get(task)
        if not config:
            print(f"[skip] Unknown task: {task}")
            continue
        ckpt = Path(__file__).resolve().parent / config["active_checkpoint"]
        if not ckpt.is_file():
            print(f"[skip] Missing checkpoint: {ckpt.name}")
            continue
        out = export_checkpoint_to_onnx(ckpt, opset=args.opset)
        size_mb = round(out.stat().st_size / (1024 * 1024), 2)
        print(f"[ok] {task}: {ckpt.name} -> {out.name} ({size_mb} MB)")


if __name__ == "__main__":
    main()
