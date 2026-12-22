"""Cut the DINish variable font down to what the site uses.

Input:  node_modules/@fontsource-variable/dinish (166 kB: three axes, 548 characters)
Output: src/assets/fonts/dinish.woff2 (upright, normal width, weight 400 to 600, English and French characters)

Run from frontend/ after upgrading the package:
    pip install fonttools brotli
    python scripts/subset_font.py
"""

import shutil
from io import BytesIO
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "node_modules/@fontsource-variable/dinish"
OUTPUT = ROOT / "src/assets/fonts"

CHARACTERS = "".join(map(chr, [*range(0x20, 0x7F), *range(0xA0, 0x100)])) + "ŒœŸ‘’“”–—…•‹›€−"
# tnum: aligned figures in tables. The rest is needed to shape and space text correctly.
FEATURES = ["ccmp", "kern", "liga", "locl", "mark", "tnum"]


def main() -> None:
    font = TTFont(SOURCE / "files/dinish-latin-wght-normal.woff2")
    instancer.instantiateVariableFont(font, {"wdth": 100, "slnt": 0, "wght": (400, 600)}, inplace=True)
    # Reload: the instancer drops the variations of unchanged glyphs, which the subsetter still looks up.
    buffer = BytesIO()
    font.flavor = None
    font.save(buffer)
    font = TTFont(BytesIO(buffer.getvalue()))

    options = subset.Options(layout_features=FEATURES, name_IDs=["*"], drop_tables=["meta"])
    subsetter = subset.Subsetter(options)
    subsetter.populate(text=CHARACTERS)
    subsetter.subset(font)
    font.flavor = "woff2"
    font.save(OUTPUT / "dinish.woff2")
    shutil.copy(SOURCE / "LICENSE", OUTPUT / "OFL.txt")
    print(f"{(OUTPUT / 'dinish.woff2').stat().st_size / 1000:.1f} kB")


if __name__ == "__main__":
    main()
