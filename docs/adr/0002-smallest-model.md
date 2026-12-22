# 0002. Use the smallest detector, YOLOv8n

Status: accepted, 2026-12-22

## Context

Six detectors of four sizes were trained in 2025. A 26M-parameter YOLOv8m was used, although the 3M-parameter YOLOv8n had the best validation score.

## Decision

Deploy the YOLOv8n. It was ranked first on validation, and the test set confirmed it. The numbers are in `ml/README.md`.

## Other options

- **Keep the YOLOv8m.** Five times slower on the same CPU, with no better score.
- **Train a newer architecture.** All six runs score within 0.016 mAP50 of each other, which suggests the data is the limit.

## Consequences

- About 35 ms per photo on a laptop, and roughly 100 ms on one thread as deployed.
- Better data, not a bigger model, is the next step for accuracy.
