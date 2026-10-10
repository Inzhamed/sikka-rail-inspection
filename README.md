# Rail View Guardian

**AI-assisted rail defect detection, from an inspection photo to a repair report.**

[![CI](https://github.com/Inzhamed/rail-view-guardian/actions/workflows/ci.yml/badge.svg)](https://github.com/Inzhamed/rail-view-guardian/actions/workflows/ci.yml)
![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)
![Python 3.12](https://img.shields.io/badge/python-3.12-3776ab)
![React + TypeScript](https://img.shields.io/badge/react-typescript-61dafb)

**[Live demo](https://inzhamed.github.io/rail-view-guardian/)** (no sign-up) ·
[Model card](ml/README.md) · [API](backend/README.md) · [Desktop app](desktop/README.md)

![Dashboard](docs/screenshots/dashboard.png)

A two-stage computer-vision pipeline finds the rail in a photo and detects **squats**, **squat
clusters** and **rail joints** on the rail head. Every defect lands on a map of the network with
its photo, and maintenance teams take it from there: schedule, repair, add notes, file a report.

Started as my end-of-cycle project (PFC) during an internship at **CDTA** (Centre de
Développement des Technologies Avancées) in 2025 with a team of five USTHB students, and rebuilt
in 2026 as one tested, deployable system.

## Highlights

- **0.989 mAP@50 / 0.739 mAP@50-95** on 184 held-out test images, measured with the exact code
  the API runs ([model card](ml/README.md)).
- **3M-parameter model, ~35 ms per image on a laptop CPU**: no GPU and no PyTorch on the server.
- **Measured, not assumed**: re-scoring every 2025 experiment on the untouched test set showed the
  smallest model (YOLOv8n) beating the YOLOv8m we shipped (0.989 vs 0.970 mAP@50) at 3× the speed.
- **Train/serve mismatches found and fixed**: grayscale input, rail crop only where it helps,
  and a validation-tuned border that recovered +3 pts mAP@50 for the 2025 model.
- **Secure by default**: JWT roles, rate limiting, a sandboxed public demo whose data expires
  after 24 h, unguessable image URLs, 50 backend tests in CI.

<table>
  <tr>
    <td width="62%"><img src="docs/screenshots/detect.png" alt="Detect page"></td>
    <td><img src="docs/screenshots/mobile-dashboard.png" alt="Dashboard on a phone"></td>
  </tr>
  <tr>
    <td>Detect: the rail is found, cropped and turned upright, then the joint is detected.</td>
    <td>Works on phones.</td>
  </tr>
</table>

## How it works

```mermaid
flowchart LR
    subgraph Clients
        W[Web dashboard<br/>React + TypeScript]
        D[Desktop field tool<br/>PySide6]
    end
    subgraph API[FastAPI on CPU]
        R[Rail localiser<br/>YOLOv8n] --> P[Crop, rotate,<br/>grayscale, pad]
        P --> M[Defect detector<br/>YOLOv8n]
    end
    W -- photo --> R
    D -- photo --> R
    M -- detections --> DB[(MongoDB<br/>defects, photos,<br/>reports, users)]
    DB --> W
```

1. **Capture**: a photo is uploaded from the web app or the desktop field tool.
2. **Find the rail**: colour photos go through a YOLOv8n rail localiser; the crop is turned
   upright to match the training images. Grayscale close-ups skip this step.
3. **Detect defects**: a YOLOv8n defect detector runs with ONNX Runtime on the grayscale rail head.
4. **Act on it**: the technician places the defect on the map and saves it. Status changes,
   notes and repair reports are tracked per defect.

## Results

| Class | Precision | Recall | mAP@50 | mAP@50-95 |
|---|---|---|---|---|
| Squat | 0.970 | 0.925 | 0.971 | 0.473 |
| Squat cluster (`SSquats`) | 1.000 | 0.960 | 0.995 | 0.836 |
| Rail joint | 0.986 | 1.000 | 0.995 | 0.657 |
| Healthy | 0.991 | 1.000 | 0.995 | 0.988 |
| **All** | **0.987** | **0.971** | **0.989** | **0.739** |

These are scores on images from the same sources as the training data, and each source mostly
carries one class; expect lower accuracy on photos from other cameras. Limitations and the full
evaluation protocol are in the [model card](ml/README.md).

## v1 (2025) → v2 (2026)

| | v1: PFC, 2025 | v2: rebuild, 2026 |
|---|---|---|
| Inference | Desktop app ran PyTorch locally | API runs ONNX Runtime on CPU; any client can upload |
| Model | YOLOv8m, 26M params, scored on validation only | YOLOv8n, 3M params, chosen on the untouched test set |
| Photos | Stayed on the PC that ran detection (broken on the web) | Stored with each defect, served by the API |
| Security | No auth on the API; database password in source | JWT roles, rate limits, secrets only in env vars |
| Map | Leaflet from a CDN, centered on Chicago; defect types did not match the model's classes | Algeria's rail network from OpenStreetMap; classes come from the API |
| Quality | No tests | 50 backend tests, strict TypeScript, CI building Docker images |

<details>
<summary>The v1 dashboard</summary>

![v1 dashboard](docs/v1-dashboard.png)

</details>

## Run it locally

With Docker:

```bash
docker compose up --build
```

Dashboard at http://localhost:8080, API docs at http://localhost:8000/docs. Sign in with the
`ADMIN_EMAIL` / `ADMIN_PASSWORD` from `docker-compose.yml`, or use the demo button.

Without Docker (Python 3.11+, Node 20+, a MongoDB on localhost):

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate            # macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env              # then set JWT_SECRET
uvicorn app.main:create_app --factory --reload
```

```bash
cd frontend
npm install
npm run dev
```

Load the sample map data with `python -m app.seed --images <folder of test images>`. Seeded records
are labelled *Sample data* in the app: real model outputs on test images, with simulated locations
and follow-up.

## Repository

```
backend/    FastAPI API, ONNX inference pipeline, tests, Dockerfile
frontend/   React + TypeScript dashboard (Vite, Tailwind, shadcn/ui, Leaflet)
desktop/    PySide6 field tool that talks to the API
ml/         Evaluation, ONNX export, quantisation, parity checks, model card
docs/       Screenshots and model plots
```

## Credits

- **2025 team (PFC, USTHB, internship at CDTA):** Hamed Abdelaziz Inezarene and teammates.
- **Data:** rail images collected and labelled within CDTA's Roboflow workspace.
- **Maps:** © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL), tiles
  and the rail-network overlay.
- Built on [Ultralytics YOLOv8](https://github.com/ultralytics/ultralytics),
  [ONNX Runtime](https://onnxruntime.ai), [FastAPI](https://fastapi.tiangolo.com),
  [shadcn/ui](https://ui.shadcn.com) and [Leaflet](https://leafletjs.com).

## License

[AGPL-3.0](LICENSE). The detectors are trained with Ultralytics YOLOv8, which is AGPL-3.0, so
this project uses the same license.
