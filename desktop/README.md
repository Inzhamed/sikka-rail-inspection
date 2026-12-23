# Sikka Inspector

The desktop field tool of [Sikka: rail defect detection from photos](../README.md). Open a rail photo,
let the server inspect it, check the finding on the photo, enter where it was and save it. Records that are
already saved can be corrected.

It is a thin client of the same API as the web app: no models, no database access, no photos kept. It
remembers the server address and the last email in the user's settings, never the password. In 2025 this
app ran the models itself and wrote straight to the database.

## Run

Python 3.12:

```bash
python -m venv .venv
.venv\Scripts\activate                 # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python -m sikka_inspector
```

Sign in with an account, or open the demo if the server allows it. The default server is
`http://localhost:8000/api`; see [backend/README.md](../backend/README.md) to start one.

| Keys | |
|---|---|
| Ctrl+O, Ctrl+I, Ctrl+S, Ctrl+R | Open, inspect, save, correct records |
| Alt with an underlined letter | Go to a button or a field |
| Tab | Open, crop, records, inspect, result, missed damage, location, save |

## What it takes care of

- **The result belongs to the photo on screen.** The bytes that are shown are the bytes that are sent,
  and an answer to an earlier request is dropped.
- **No guessed location.** Latitude and longitude come from the photo when the camera wrote them into it, and
  the form says so. Otherwise they start empty and are required. Pasting "36.75, 3.06" fills both; decimal
  commas work too. The date of the photo works the same way, but can stay empty.
- **Several findings.** When the model found more than one, people choose which to save. Each becomes a record of its own.
- **Damage the model missed.** People can report a squat or a squat cluster in any photo that shows a rail,
  next to what the model found or instead of it.
- **Only findings are saved, once.** Repeating a save returns the record the server already has. Healthy
  rail and empty results cannot be saved, unless someone reports missed damage.
- **Corrections.** "Records" lists what the person may change. The place and severity can be corrected, and a
  record can be marked as a false alarm or reopened. The history shows who changed what. When someone else
  changed the record first, their version is shown and nothing is overwritten. Planning a repair, notes and
  reports are on the website.
- **Boxes are drawn here,** from fractions of the upright photo. EXIF orientation is applied like on the
  server, for JPEG, PNG and WebP.
- **Interruptions.** If the server is asleep or the session has ended, the action waits, then continues
  after the server answers or after a new sign-in. Demo sessions renew by themselves. When the server
  asks to wait, the app shows how long.
- **Passwords.** The app warns before it sends one over plain HTTP to another computer.

## Code

| Module | |
|---|---|
| `api.py` | HTTP client, typed results and errors |
| `jobs.py` | One call at a time, waiting for the server or a sign-in |
| `inspector.py`, `records.py` | State of the two windows: photo and result, saved records and corrections |
| `place.py`, `wording.py` | What is typed in the forms, all sentences |
| `photo_origin.py`, `orientation.py` | Place, date and orientation from the EXIF data |
| `photo_file.py`, `photo_view.py` | Decoding, and drawing the boxes |
| `sign_in.py`, `window.py`, `save_form.py`, `records_window.py`, `widgets.py` | Widgets |
| `background.py` | The bridge to background threads |
| `theme.py`, `nameplate_path.py` | Colours and shapes from [the design system](../docs/design/system.md) |

Everything above `photo_file.py` in this table works without Qt.

## Test

```bash
pip install -r requirements-dev.txt
python -m pytest                       # no server and no screen needed
```

On a bare Linux machine Qt also needs system packages such as `libegl1`.

The tests in `test_live_api.py` talk to a real server and are skipped unless you name one. They save a
demo record, so use a test database:

```bash
set SIKKA_TEST_SERVER=http://localhost:8000/api      # macOS/Linux: export SIKKA_TEST_SERVER=...
python -m pytest
```

## Dependencies

`requirements.in` and `requirements-dev.in` list what the code uses, the `.txt` files are lock files with
hashes. Rebuild them with [uv](https://docs.astral.sh/uv/):

```bash
uv pip compile requirements.in --universal --python-version 3.12 --generate-hashes -o requirements.txt
uv pip compile requirements-dev.in --universal --python-version 3.12 --generate-hashes -o requirements-dev.txt
```

## Build a Windows executable

```bash
pip install pyinstaller
pyinstaller --onefile --windowed --name SikkaInspector --paths . sikka_inspector/__main__.py
```

The result is `dist/SikkaInspector.exe`. It is not signed, so Windows warns when it is opened.

## Licences

The sign plate uses outlines from Noto Kufi Arabic and DINish, both under the SIL Open Font License 1.1.
The app itself uses the system font.
