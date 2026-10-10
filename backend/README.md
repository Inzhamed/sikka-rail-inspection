# Rail View Guardian API

FastAPI service that runs the detection pipeline and stores defects, photos, reports and users in
MongoDB. Inference uses ONNX Runtime on CPU; PyTorch is only needed in `ml/`.

## Run

```bash
python -m venv .venv
.venv\Scripts\activate                 # macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env                   # set JWT_SECRET and, for a first admin, ADMIN_EMAIL/ADMIN_PASSWORD
uvicorn app.main:create_app --factory --reload
```

Interactive docs: http://localhost:8000/docs

```bash
pytest                                 # 50 tests, in-memory MongoDB, fake models
ruff check . && ruff format --check .
python -m app.seed --images <dir> --count 45 --reset   # sample data for the demo map
```

## Configuration

All settings are environment variables (or `backend/.env`), defined in `app/config.py`.

| Variable | Default | |
|---|---|---|
| `MONGO_URI` | `mongodb://localhost:27017` | MongoDB connection string |
| `MONGO_DB` | `rail_view_guardian` | Database name |
| `JWT_SECRET` | *(required)* | Signing key for access tokens |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated allowed frontend origins |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | — | Creates the first admin on startup if there is none |
| `DEMO_ENABLED` | `true` | Allow password-less demo sessions |
| `DEMO_TTL_HOURS` | `24` | Lifetime of defects saved in the demo |
| `DEMO_ANALYSES_PER_HOUR` | `30` | Per-IP limit on demo analyses |
| `RAIL_CONFIDENCE`, `DEFECT_CONFIDENCE` | `0.30`, `0.25` | Detection thresholds |

## API

| Method & path | Who | |
|---|---|---|
| `POST /api/auth/login` | public | Email + password → JWT (rate limited) |
| `POST /api/auth/demo` | public | Demo session, no account |
| `GET /api/auth/me` | signed in | Current user |
| `POST /api/analyses` | inspectors* | Upload a photo (`image`, optional `railCrop=auto\|always\|never`) → detections and images; nothing is saved yet |
| `POST /api/defects` | inspectors* | Save an analysis as a defect with its location |
| `GET /api/defects` | signed in | List, filter by `status`, `severity`, `type` |
| `PATCH /api/defects/{id}` | inspectors* | Status, severity, assignee, planned date |
| `POST /api/defects/{id}/notes` | inspectors* | Add a note |
| `DELETE /api/defects/{id}` | admin | Delete a defect with its photos and reports |
| `GET/POST /api/reports` | signed in / inspectors* | Intervention reports; can mark the defect resolved |
| `GET/POST/PATCH/DELETE /api/users` | admin | User management (the last admin cannot be removed) |
| `PATCH /api/users/me`, `POST /api/users/me/password` | staff | Own profile and password |
| `GET /api/images/{id}` | public | Photos, by unguessable 128-bit id |
| `GET /api/health`, `GET /api/meta` | public | Status, class list |

\*Inspectors are admins, technicians and demo visitors. Demo visitors can only change records they
created, and those records expire after `DEMO_TTL_HOURS`.

Unsaved analyses and their photos expire after an hour (MongoDB TTL indexes).

## Deploy for free

1. **Database:** create a free MongoDB Atlas cluster, a database user, and allow network access
   from anywhere (`0.0.0.0/0`), since free hosts have no fixed IP. Copy the `mongodb+srv://`
   connection string.
2. **API on Render:** *New > Blueprint*, pick this repository; `render.yaml` sets up the service.
   Fill in `MONGO_URI`, `CORS_ORIGINS` (e.g. `https://<user>.github.io`), `ADMIN_EMAIL` and
   `ADMIN_PASSWORD`. The free plan sleeps after inactivity; the landing page wakes it in the
   background while visitors read.
3. **Dashboard on GitHub Pages:** in the repository settings, set *Pages > Source* to *GitHub
   Actions*, and add the variable `API_URL` (*Secrets and variables > Actions > Variables*), e.g.
   `https://rail-view-guardian-api.onrender.com/api`. Every push to `main` redeploys.
4. **Sample data:** run `python -m app.seed` once locally with `MONGO_URI` pointing at Atlas.

The API uses about 300 MB of RAM with both models loaded, within Render's 512 MB free tier.
