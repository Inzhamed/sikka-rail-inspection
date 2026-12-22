"""Write the API description that the frontend types are generated from.

python scripts/export_openapi.py            # rewrite openapi.json
python scripts/export_openapi.py --check    # fail if it is out of date (used in CI)
"""

import argparse
import json
import secrets
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))
from app.config import Settings  # noqa: E402
from app.main import create_app  # noqa: E402

OUT = BACKEND_DIR / "openapi.json"


def render() -> str:
    # Nothing is started: a throwaway key, no .env, no database.
    app = create_app(Settings(_env_file=None, jwt_secret=secrets.token_hex(32)))
    return json.dumps(app.openapi(), indent=2, sort_keys=True, ensure_ascii=False) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()

    if args.check:
        if OUT.read_text(encoding="utf-8") != render():
            raise SystemExit("openapi.json is out of date: run python scripts/export_openapi.py")
        return
    OUT.write_text(render(), encoding="utf-8", newline="\n")
    print(f"Wrote {OUT}")


if __name__ == "__main__":
    main()
