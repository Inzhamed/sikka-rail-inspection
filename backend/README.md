# Sikka API

FastAPI service that finds rail defects in photos and stores defects, photos, reports and users in
MongoDB. Inference uses ONNX Runtime on the CPU; PyTorch is only needed in `ml/`.

## Run

Python 3.12 and a MongoDB on `localhost:27017`:

```bash
python -m venv .venv
.venv\Scripts\activate                 # macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env                   # then set JWT_SECRET, and ADMIN_EMAIL/ADMIN_PASSWORD for a first admin
uvicorn app.main:create_app --factory --reload
```

Interactive docs: http://localhost:8000/docs

```bash
pytest                                 # in-memory database, about 20 seconds
ruff check . && ruff format --check .
python scripts/export_openapi.py       # after any change of the API; CI can run it with --check
```

A few tests need a real MongoDB, because the in-memory one cannot reproduce races. Set
`SIKKA_TEST_MONGO_URI=mongodb://localhost:27017` to run the whole suite against a server. Each test
creates its own `sikka_test_*` database and drops it afterwards.

## How a photo is inspected

1. **Refuse early.** `middleware.py` stops oversized bodies from their declared or counted size.
   `inference/photo.py` checks format, pixel count, side length and shape from the file header,
   before decoding.
2. **Wait in line.** `inference/queue.py` runs one inspection at a time in one worker thread. Eight
   more may wait; after that the answer is a 503 with `Retry-After`. Waiting uploads stay on disk.
3. **Inspect.** `inference/pipeline.py` crops colour photos to the rail, turns the crop upright and
   runs the defect model. `inference/geometry.py` maps every box back to the photo.
4. **Store.** One photo (longest side 1280 px) and one thumbnail (320 px), without EXIF data. Boxes
   are fractions of the photo, so clients draw them at any size.

Nothing becomes a defect until it is saved with a location. Unsaved results expire after an hour.

### Memory

Peak working set of a process with both models loaded, measured on Windows with Python 3.12, one
photo per process, rail crop forced. The process uses 132 MB before the photo arrives.

| Upload | Peak | Added by the photo |
|---|---|---|
| JPEG, 12 megapixels | 227 MB | 95 MB |
| JPEG, 24 megapixels | 212 MB | 80 MB |
| JPEG, 48 megapixels | 227 MB | 95 MB |
| Progressive JPEG, 25 megapixels, full colour | 307 MB | 175 MB |
| PNG, 12 megapixels | 275 MB | 143 MB |
| WebP, 12 megapixels | 332 MB | 200 MB |

JPEGs are decoded at reduced size, so 48 megapixels cost no more than 12. The other formats cannot
be, which is why their limits are lower: 50 megapixels for JPEG, 25 for progressive JPEG, 12.5 for
PNG and WebP. Linux numbers will differ; they have not been measured yet.

## Who sees what

One filter, `visible_to(user)` in `app/visibility.py`, is used by every defect and report route.

| | Sample records | Own demo records | Other visitors' records | Staff records |
|---|---|---|---|---|
| Demo visitor | read | read, change | hidden (404) | hidden (404) |
| Technician, admin | read | | hidden (404) | read, change |

Only admins delete defects. Demo records expire after `DEMO_TTL_HOURS`, and so does the session that
created them. Photos are served without a login, by a random 128-bit id.

## Configuration

Environment variables, or `backend/.env`. The server refuses to start with an unsafe value, and
never prints the value it refused.

| Variable | Default | |
|---|---|---|
| `JWT_SECRET` | required | Signing key, at least 32 random characters |
| `MONGO_URI`, `MONGO_DB` | `mongodb://localhost:27017`, `sikka` | Database |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated frontend origins |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | empty | Creates the first admin if there is none. An existing technician is never promoted |
| `ACCESS_TOKEN_MINUTES` | `480` | Length of a staff session |
| `DEMO_ENABLED` | `true` | Allow sessions without an account |
| `SEED_SAMPLE_DATA` | `false` | Keep the sample records in the database, dated relative to today |
| `DEMO_TTL_HOURS` | `24` | Lifetime of demo sessions and records |
| `DEMO_ANALYSES_PER_HOUR` | `30` | Inspections per visitor address |
| `DEMO_ANALYSES_PER_DAY_TOTAL` | `1000` | Inspections for all demo visitors together |
| `CLIENT_IP_HEADER`, `CLIENT_IP_HOPS` | empty, `1` | Where to read the visitor's address, see below |
| `MAX_UPLOAD_MB` | `10` | Largest photo file |
| `INFERENCE_QUEUE_SIZE` | `8` | Photos that may wait |
| `ONNX_THREADS`, `ONNX_MEMORY_ARENA` | `1`, `false` | For a small CPU. `0` and `true` are faster on a large one; results are identical |
| `RAIL_CONFIDENCE`, `DEFECT_CONFIDENCE` | `0.30`, `0.25` | Detection thresholds |

### Visitor addresses

Limits are counted per visitor address. By default the server uses the address of the connection and
ignores every forwarding header, because a visitor can write those. Behind a proxy, that makes all
visitors share one limit: too strict, but not open to abuse.

Set `CLIENT_IP_HEADER` to a header that the proxy itself sets. For a list such as `X-Forwarded-For`,
`CLIENT_IP_HOPS` says which entry to use, counted from the right.

`render.yaml` uses `CF-Connecting-IP`, which Cloudflare sets in front of Render. Render does not
document it, so **check it after the first deploy**:

```bash
for i in $(seq 1 35); do
  curl -s -o /dev/null -w "%{http_code} " -X POST -H "CF-Connecting-IP: 203.0.113.$i" \
    https://<your-api>/api/auth/demo
done
```

The last answers must be `429`. If all 35 are `200`, visitors can choose their own address: remove
`CLIENT_IP_HEADER`. Then open the demo from another network. If it answers `429` too, the header is
missing and everybody shares one limit.

## API

The full description is in `openapi.json`, which the frontend types are generated from. Every error
is `{"detail": "one sentence"}`. 429, and 503 when busy or starting, carry `Retry-After` in seconds.

| Method and path | Who | |
|---|---|---|
| `GET /api/health` | public | Is the process alive? |
| `GET /api/ready` | public | Are the database and the models usable? 503 if not |
| `GET /api/meta` | public | Classes, limits, demo settings |
| `POST /api/auth/login`, `POST /api/auth/demo` | public | Open a session |
| `GET /api/auth/me` | signed in | Current user |
| `POST /api/analyses` | signed in | Inspect a photo: `image`, and optionally `railCrop` = `auto`, `always` or `never` |
| `POST /api/defects` | signed in | Save an analysis with its location. Repeating it returns the same defect |
| `GET /api/defects`, `GET /api/defects/{id}` | signed in | Filter by `status`, `severity`, `type`; page with `limit`, `offset` |
| `PATCH /api/defects/{id}` | signed in | Status, severity, team, planned date, description |
| `POST /api/defects/{id}/notes` | signed in | Add a note |
| `DELETE /api/defects/{id}` | admin | Delete a defect with its photos and reports |
| `GET /api/reports`, `POST /api/reports` | signed in | Intervention reports, newest 500; can mark the defect resolved |
| `/api/users` | admin | Manage accounts. The last admin cannot be demoted |
| `PATCH /api/users/me`, `POST /api/users/me/password` | staff | Own profile and password |
| `GET /api/images/{id}` | public | A photo or thumbnail |

Status moves: pending to scheduled, in-progress or resolved; scheduled to pending, in-progress or
resolved; in-progress to scheduled or resolved; resolved back to pending. Anything else is a 409.

A new password or role ends all open sessions of that account, including the one that made the change.

## Sample data

Sixteen records built from the eight photos in `app/data/samples`. The photos and the model's results
are real; places, dates and follow-up are simulated, and every text says so. With
`SEED_SAMPLE_DATA=true` the server writes them at startup and moves their dates once a day. By hand:

```bash
python -m app.seed             # write them now
python -m app.seed --remove    # remove them
```

Only documents marked `source: "seed"` are touched. After a change of model, thresholds or records,
run `python scripts/make_samples.py`: it rewrites the stored results here and in
`frontend/public/samples`, which the website shows while the server sleeps.

## Dependencies

`requirements.in` and `requirements-dev.in` list what the code uses. The `.txt` files are complete
lock files with hashes, valid on Linux, macOS and Windows. They are built with
[uv](https://docs.astral.sh/uv/), because `pip-compile` on Windows leaves out packages that only
Linux needs:

```bash
pip install uv
uv pip compile requirements.in --universal --python-version 3.12 --generate-hashes -o requirements.txt
uv pip compile requirements-dev.in --universal --python-version 3.12 --generate-hashes -o requirements-dev.txt
```

Add `--upgrade` to move to newer versions.

## Logs

One JSON line per request: request id (also in the `X-Request-ID` header), method, path pattern,
status, duration and, for inspections, the time spent waiting and in each model. No addresses,
emails, tokens or image ids. Error lines show the type and place of an error, not its text.

## Deploy for free

1. **Database:** create a free MongoDB Atlas cluster and a database user, and allow access from
   anywhere (`0.0.0.0/0`), since free hosts have no fixed address. Copy the `mongodb+srv://` string.
2. **API on Render:** *New > Blueprint*, pick this repository. Set `region` in `render.yaml` to the
   one closest to the Atlas cluster, then fill in `MONGO_URI`, `CORS_ORIGINS` (for example
   `https://<user>.github.io`), `ADMIN_EMAIL` and `ADMIN_PASSWORD`. The sample records appear by
   themselves. The free plan sleeps when unused.
3. **Check** that `/api/ready` answers 200, then check the visitor addresses as described above.
4. **Dashboard on GitHub Pages:** set *Pages > Source* to *GitHub Actions* and add the variable
   `API_URL`, for example `https://sikka-api.onrender.com/api`.

Run a single instance: limits and the waiting line are kept in memory. They reset on restart.
