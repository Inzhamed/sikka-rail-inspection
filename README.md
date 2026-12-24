# Sikka: rail defect detection from photos

**Find rail damage in a photo. Follow the repair on a map.**

<!-- After the first deployment, uncomment the demo link and the CI badge below.
**[Open the demo](https://inzhamed.github.io/sikka-rail-inspection/)** (no sign-up)

[![CI](https://github.com/Inzhamed/sikka-rail-inspection/actions/workflows/ci.yml/badge.svg)](https://github.com/Inzhamed/sikka-rail-inspection/actions/workflows/ci.yml)
-->

![The landing page: a strip of rail photos with the damage marked in each](docs/screenshots/landing.png)

Sikka marks squats (small depressions caused by repeated wheel contact) and rail joints in photos of
the rail surface. Each finding you save goes on a map of Algeria's rail network with its photo,
severity, notes and repair reports.

It began in 2025 as the end-of-cycle project (PFC) of a team of five USTHB students, on internship at
CDTA in Algiers. I rebuilt it in 2026: the API, the web app, the desktop tool and the way the models
are measured. The name is Arabic for the track (سكة), short for *sikkat hadid*, the railway.

**In a minute, for engineers**

- Two YOLOv8n models run one after the other in a FastAPI service, on CPU with ONNX Runtime. No
  PyTorch on the server.
- Measuring the 2025 models again showed we had picked the wrong one. The smallest already led in our
  own validation logs. It scores 0.988 against 0.973 mAP50 on the same 175 test photos, and takes
  35 ms against 198 ms per photo on the same laptop.
- Nine of the 184 test photos turned out to be [in the training set too](ml/results/duplicates.json), so
  those scores leave them out. A stricter test, on footage held out in whole blocks, gives
  [0.970](#results).
- The demo opens on stored results, so it also works while a free server sleeps. Visitors see sample
  records and their own, and what they save is deleted after 24 hours.

[Model card](ml/README.md) | [Architecture](docs/architecture.md) | [Decisions](docs/adr/README.md) | [API](backend/README.md) | [Web app](frontend/README.md) | [Desktop tool](desktop/README.md) | [Testing](docs/testing.md) | [Technical debt](docs/tech-debt.md) | [Brand and voice](docs/brand.md)

<table>
  <tr>
    <td width="40%"><img src="docs/screenshots/inspect.png" alt="Inspect: a rail photo with a squat marked, the verdict beside it"></td>
    <td width="40%"><img src="docs/screenshots/map.png" alt="Map: sample defects on Algeria's rail network, worst first in the list"></td>
    <td><img src="docs/screenshots/phone.png" alt="The same result on a phone"></td>
  </tr>
  <tr>
    <td>Inspect: what was found, and where in the photo.</td>
    <td>Map: sample records, worst first.</td>
    <td>On a phone.</td>
  </tr>
</table>

## How it works

```mermaid
flowchart LR
    subgraph Site["Static site"]
        W["Web app<br/>draws boxes on the photo"]
        S["Stored demo<br/>8 results, sample records"]
    end
    D["Desktop field tool"]
    subgraph API["FastAPI on CPU"]
        G["Checks<br/>size, format, limits"] --> Q["Bounded queue<br/>one photo at a time"]
        Q --> R["Rail model<br/>find, crop, turn upright"]
        R --> M["Defect model<br/>grayscale, gray border"]
        M --> F["Boxes as fractions<br/>of the original photo"]
    end
    S -->|works while the API sleeps| W
    W -->|photo| G
    D -->|photo| G
    Q -->|full| B["503 and Retry-After"]
    F -->|result| W
    F -->|result| D
    F --> DB[("MongoDB<br/>photo, thumbnail,<br/>defects, reports")]
```

1. **Find the rail.** A close-up of the rail is used whole. In any other photo, a first model locates the
   rail, crops it and turns it upright. A photo that shows no rail surface gets no result.
2. **Mark what is on it.** A second model marks squats, squat clusters and joints. A joint is a normal
   part of the track, so the app shows it as "Monitor", not as damage.
3. **Draw it where it is.** The API returns boxes as fractions of the original photo, so any client can
   draw them at any size.
4. **Follow the repair.** Place the finding on the map (a photo that says where and when it was taken fills that in), schedule the work, add notes, file a report.
5. **Correct it.** Move a wrong place, mark a false alarm, report damage the model missed, or correct a report. One photo can give several records, each with its own repair. The history keeps who changed what.

## Results

Scores run from 0 to 1. They cover the defect model on grayscale close-ups, not the step that finds
the rail in a colour photo.

| Test | Photos | mAP50 | mAP50-95 |
|---|---|---|---|
| Deployed model, without the 9 copies | 175<!-- score:test_dedup.images --> | **0.988**<!-- score:test_dedup.mAP50 --> (0.976 to 0.994) | 0.738<!-- score:test_dedup.mAP50_95 --> (0.712 to 0.767) |
| Same model retrained, whole blocks of footage held out | 171<!-- score:strict_split.test.images --> | **0.970**<!-- score:strict.mAP50 --> (0.942 to 0.988) | 0.691<!-- score:strict.mAP50_95 --> (0.660 to 0.728) |
| Deployed model, all test photos, copies included | 184<!-- score:test_all.images --> | 0.989<!-- score:test_all.mAP50 --> | 0.738<!-- score:test_all.mAP50_95 --> |

The ranges are 95% bootstrap intervals. With so few photos, small differences mean little.

![Both tests side by side, for every class](docs/model/scores.png)

The strict test is the one to trust: the photos before and after each test photo were kept out of training
too. The same recipe holds up on that footage, at a lower score. Squat clusters drop the most.

**The weak number:** 0.465<!-- score:test_dedup.per_class.Squats.mAP50_95 --> mAP50-95 on squats. The
model finds them but draws loose boxes around them.

**Small against large.** On the 175 photos the small model leads the 2025 one by 0.014 mAP50 (interval
0.002 to 0.033). On mAP50-95 the two can't be told apart. The clear gain is speed.

**One gray border was worth 3 points.** The validation code padded every photo and the 2025 app did
not. Adding a 16-pixel border took the 2025 model from 0.940 to 0.970 mAP50 on all 184 photos, with no
retraining.

**Speed.** With the settings the API uses (one thread), the defect model takes about 99 ms per photo on
an i5-12450H laptop. With all cores it took 35 ms, against 198 ms for the 2025 model.

The files behind these numbers are in [`ml/results/`](ml/results), and the
[model card](ml/README.md) has per-class scores, the method and the error analysis.

### What it gets wrong

- The training and test photos come from the same few sources, and each source mostly shows one kind of
  finding. Expect lower scores on photos from other cameras.
- There is no set of colour field photos labelled with these classes, so accuracy on them is unknown.
- It can still take another picture for a rail. In our test, 2 of 42 pictures without a rail got a finding, and
  about 1 in 10 medium-distance rail photos was refused. The person can always ask for a result anyway.
- Large, faint damage is its hardest case. In the strict test it called 2 of 35 squat clusters healthy.
- Most of its false alarms are extra squat boxes on marks nobody labelled.
- The dataset does not define the "squat cluster" label (`SSquats`). The name is our reading of it.
- It has not been tested for safety decisions and does not replace an inspection.

## 2025 and 2026

| | 2025, team of five | 2026, rebuilt |
|---|---|---|
| Defect model | YOLOv8m, 26 million parameters | YOLOv8n, 3 million parameters, also trained in 2025 |
| mAP50, same 175 photos | 0.973 | 0.988 |
| Time per photo, same laptop, all cores | 198 ms | 35 ms |
| Where it runs | On the inspector's PC, with PyTorch | In the API, with ONNX Runtime |
| Photos | Stayed on the PC that made them | Stored with each defect |
| Access | No sign-in on the API | Roles, rate limits, a demo that expires |
| Map | Centred on Chicago | Algeria's rail network, from OpenStreetMap |
| Tests | None | Automated tests and strict types |

<details>
<summary>The 2025 dashboard</summary>

![The 2025 dashboard](docs/v1-dashboard.png)

</details>

## Run it locally

With Docker, put a secret in a `.env` file at the repository root, then start everything:

```bash
echo "JWT_SECRET=$(python -c 'import secrets; print(secrets.token_urlsafe(48))')" > .env
docker compose up --build
```

The site is at http://localhost:8080 and the API docs at http://localhost:8000/docs. Use the demo
button. To sign in as staff, add `ADMIN_EMAIL` and `ADMIN_PASSWORD` to `.env` and start again.

Without Docker, you need Python 3.12, Node 24 and MongoDB on localhost:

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

The [API guide](backend/README.md) covers settings, sample data and deployment.

## Repository

```
backend/    FastAPI service, ONNX inference, tests
frontend/   React and TypeScript web app
desktop/    PySide6 field tool that uses the same API
ml/         Evaluation, export, results and model card
docs/       Architecture, decisions, design, testing, brand guide
```

## Credits

- **2025:** a team of five USTHB students, on internship at CDTA (Centre de Développement des
  Technologies Avancées).
- **2026:** rebuilt by [Hamed Abdelaziz Inezarene](https://github.com/Inzhamed).
- **Data:** rail photos collected and labelled in CDTA's Roboflow workspace. The dataset is private;
  this repository holds 8 sample photos.
- **Maps:** © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, ODbL.
- **Built with** [Ultralytics YOLOv8](https://github.com/ultralytics/ultralytics),
  [ONNX Runtime](https://onnxruntime.ai), [FastAPI](https://fastapi.tiangolo.com),
  [Leaflet](https://leafletjs.com) and [shadcn/ui](https://ui.shadcn.com).

Sikka is a portfolio project. It is not affiliated with or endorsed by SNTF.

## License

[AGPL-3.0](LICENSE), because the detectors are trained with Ultralytics YOLOv8, which is AGPL-3.0.
