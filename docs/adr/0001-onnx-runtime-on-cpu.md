# 0001. Serve the models with ONNX Runtime on CPU

Status: accepted, 2026-12-22

## Context

The 2025 version ran PyTorch on the inspector's PC. A web demo needs a server, and free servers have about 512 MB of memory and no GPU.

## Decision

Export both YOLOv8n models to ONNX and run them in the API process with ONNX Runtime. Our own code does the resizing, box decoding and overlap removal.

## Other options

- **PyTorch and Ultralytics on the server.** Least code, but the libraries alone exceed the memory available.
- **Run the models in the browser.** No server cost and works offline. Browsers resize images differently, so every score would need proving again, and the API could not trust results sent to it.

## Consequences

- The whole server peaks at about 340 MB, measured on Windows.
- We own the pre and post processing, so `ml/check_onnx_parity.py` and a golden test on the sample photos guard it.
- Revisit browser inference if visitors leave while waiting in the queue.
