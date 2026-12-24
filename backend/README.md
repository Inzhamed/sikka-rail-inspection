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
pytest                                 # in-memory database, under a minute
ruff check . && ruff format --check .
python scripts/export_openapi.py       # after any change of the API; CI can run it with --check
```

A few tests need a real MongoDB, because the in-memory one cannot reproduce races. Set
`SIKKA_TEST_MONGO_URI=mongodb://localhost:27017` to run the whole suite against a server. Each test
creates its own `sikka_test_*` database and drops it afterwards. `SIKKA_TEST_MONGO_PREFIX` changes the
start of the name, so two runs can share a server.

## How a photo is inspected

1. **Refuse early.** `routers/analyses.py` checks the token, the waiting line and the quota before it
   reads the first byte of the photo. At most 12 uploads are received at once; the next one gets a
   503 with `Retry-After`. `middleware.py` stops bodies that are too large (413), that send nothing for
   15 seconds or that take more than two minutes (408).
2. **Check the file.** `inference/photo.py` checks format, pixel count, side length and shape from the
   header, before decoding. It also counts the scans of a JPEG: each is a full pass over the picture,
   and a 10 MB file has room for more than 100,000. More than 100 are refused.
3. **Wait in line.** `inference/queue.py` runs one inspection at a time in one worker thread. Eight
   more may wait; after that the answer is a 503. Waiting photos over 1 MB stay on disk. A photo whose
   sender has left is dropped from the line.
4. **Inspect.** `inference/pipeline.py` uses close-ups whole and crops other photos to the rail, turns the crop upright and
   runs the defect model. `inference/geometry.py` maps every box back to the photo.
5. **Store.** One photo (longest side 1280 px, at most 300 KB) and one thumbnail (320 px, at most
   30 KB). Only pixels are kept: location, camera data, comments and colour profile are all dropped.
   The profile is not applied first, so photos in a wide colour space look slightly duller. Boxes are
   fractions of the photo, so clients draw them at any size.

Nothing becomes a defect until it is saved with a location. Unsaved results expire after an hour.

Two limits remain. Decoding stops after 30 seconds, but only between blocks of a JPEG or PNG: a WebP
is decoded in one step, bounded by its pixel count. And a visitor with a demo session can occupy the
12 upload places with slow connections, for up to two minutes, until the hourly quota is used up.

### Memory

Peak resident memory (`VmHWM` in `/proc`) of the whole server, one photo per process, rail crop
forced. Measured on Ubuntu 24.04 in WSL with Python 3.12, a local MongoDB, the allocator settings of
the `Dockerfile`, and a control group limited to 512 MB without swap. The server uses 158 MB before
the photo arrives.

| Upload | Peak |
|---|---|
| JPEG, 12 megapixels | 252 MB |
| JPEG, 24 megapixels | 240 MB |
| JPEG, 48 megapixels | 253 MB |
| Progressive JPEG, 25 megapixels, full colour | 332 MB |
| PNG, 12 megapixels | 301 MB |
| WebP, 12 megapixels | 356 MB |
| Several of these in a row, in one process | 364 to 379 MB |
| WebP, 12 megapixels, with 400 stalled uploads | 391 MB |

A separate test of the same limits reached 388 MB with a single photo, so plan for about 390 MB. It
has not been measured on Render.

JPEGs are decoded at reduced size, so 48 megapixels cost no more than 12. The other formats cannot
be, which is why their limits are lower: 50 megapixels for JPEG, 25 for progressive JPEG, 12.5 for
PNG and WebP.

## Who sees what

One filter, `visible_to(user)` in `app/visibility.py`, is used by every defect and report route.

| | Sample records | Own demo records | Other visitors' records | Staff records |
|---|---|---|---|---|
| Demo visitor | read | read, change, delete | hidden (404) | hidden (404) |
| Technician, admin | read | | hidden (404) | read, change |

Only admins delete staff records, and nobody can change or delete a sample record. Demo records expire after `DEMO_TTL_HOURS`, and so does the session that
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
| `MAX_PARALLEL_UPLOADS` | `12` | Photos that may be received at the same time |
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
for header in CF-Connecting-IP X-Forwarded-For; do
  for i in $(seq 1 35); do
    curl -s -o /dev/null -w "%{http_code} " -X POST -H "$header: 203.0.113.$i" \
      https://<your-api>/api/auth/demo
  done; echo
done
```

The first line must have no `200` after the thirtieth, the second must end in `429`. On 24 December 2026
Cloudflare refused every request of the first line itself (`403`), and the second ended in `429`. If all
35 are `200`, visitors can choose their own address: remove `CLIENT_IP_HEADER`. Then open the demo from
another network. If it answers `429` too, the header is missing and everybody shares one limit.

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
| `POST /api/defects` | signed in | Save findings of an analysis with their location, each as a defect. Repeating it returns the same defects |
| `GET /api/defects`, `GET /api/defects/{id}` | signed in | Filter by `status`, `severity`, `type`; page with `limit`, `offset` |
| `PATCH /api/defects/{id}` | signed in | Status, severity, team, planned date, place, description |
| `POST /api/defects/{id}/notes` | signed in | Add a note |
| `DELETE /api/defects/{id}` | admin, demo (own records) | Delete a defect with its photos and reports |
| `GET /api/reports`, `POST /api/reports` | signed in | Intervention reports, newest 500; can mark the defect resolved |
| `PATCH /api/reports/{id}` | signed in | Correct a report. What it said before is kept in `corrections` |
| `/api/users` | admin | Manage accounts. The last admin cannot be demoted or deleted |
| `PATCH /api/users/me`, `POST /api/users/me/password` | staff | Own profile and password |
| `GET /api/images/{id}` | public | A photo or thumbnail |

Status moves: pending to scheduled, in-progress or resolved; scheduled to pending, in-progress or
resolved; in-progress to scheduled or resolved; resolved back to pending. Anything open can become a
false-alarm, which goes back to pending. Anything else is a 409.

The history of a defect says who changed its status, place, severity, team and planned date, with the value
before and after. A repair can't be planned for a day in the past.

`detectedAt` is when a defect was saved. `photoTakenAt` is when its photo was taken. The client sends it, because
the server drops the metadata of a photo, and it is null when nobody knows. A date in the future or before 2001 is
a 422.

A correction of a report sends `seenCorrections`, the number of corrections on the person's screen. When there
are more by then, it is a 409 and nothing is overwritten.

A `location` in a `PATCH` replaces the whole place, and the old one stays in the history.

`POST /api/defects` takes `detections`, the positions of the findings to save, and `missed`, the types of
damage the model did not find. With neither, it saves the main finding. The answer is the most urgent
defect, and its `samePhoto` lists the others. A defect from `missed` has `foundBy: "person"`, no
`confidence` and no `detectionIndex`. The photo is deleted with the last defect that uses it.

A `PATCH` can carry `seen`, the values that were on the person's screen, for example
`{"status": "scheduled", "seen": {"status": "pending"}}`. If a colleague has changed that value in the
meantime, the answer is a 409 and nothing is overwritten. The website always sends it.

A new password or role ends all open sessions of that account, including the one that made the change.

## Sample data

Sixteen records built from the eight photos in `app/data/samples`. The photos and the model's results
are real; places, dates and follow-up are simulated, and every text says so. With
`SEED_SAMPLE_DATA=true` the server writes them at startup and moves their dates once a day. If that
fails, it tries again after a minute. By hand:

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
   `API_URL`, for example `https://<your-api>/api`. Copy the address from Render: it may add letters to the name.

Run a single instance: limits, the waiting line and the lock that protects the last admin are kept in
memory. The limits reset on restart.
