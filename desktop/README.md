# Rail Inspector (desktop)

A small field tool for inspectors: open a rail photo, send it to the API for analysis, check the
result, enter the location and save the defect. It holds no credentials, models or data; the
server URL and last email are kept in the user's settings.

In v1 this app ran the models locally and wrote straight to MongoDB with a password in the source
code. It is now a thin client of the same API as the web dashboard.

```bash
python -m venv .venv
.venv\Scripts\activate            # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python -m rail_inspector
```

Sign in with an account, or use demo access against a server with demo mode enabled.

Integration tests run against a live API:

```bash
set RVG_TEST_SERVER=http://localhost:8000/api      # macOS/Linux: export RVG_TEST_SERVER=...
pip install pytest
pytest
```

Build a standalone Windows executable:

```bash
pip install pyinstaller
pyinstaller --onefile --windowed --name RailInspector rail_inspector/__main__.py
```
