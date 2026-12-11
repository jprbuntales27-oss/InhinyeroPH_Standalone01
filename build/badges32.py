"""Cut the 32 community badges out of the badge sheet as transparent PNGs, without labels.

    python -I build/badges32.py [build/art/community-badges-32.jpg]

The sheet (1600 x 900) has 4 rows of 8 white cards; each card's emblem sits above its name. Writes
build/static/badges/<id>.png (served at /badges/<id>.png), 256 x 256, in the order of BADGES in the
Members page and BADGE_IDS in dist/src/worker.js. Uses the background removal from badges.py.
"""
import sys
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from badges import OUT, cut, keep_main, square  # noqa: E402

SRC = Path(__file__).resolve().parent / "art" / "community-badges-32.jpg"

# Row by row, as on the sheet.
IDS = [
    "founder", "founding", "builder", "first", "active", "solution", "solver", "resource",
    "field", "mentor", "champion", "expert", "verified", "moderator", "licensed", "safety",
    "questioner", "consistent", "veteran", "campus", "boardmentor", "betatester", "templates", "sleuth",
    "rubberduck", "ducttape", "overengineer", "offon", "caffeine", "worksonmine", "bugfeature", "meeting",
]
# Each row's emblem band (y from, y to), above the names; card centres step 191.2 px from x = 130.
ROWS = [(154, 250), (344, 439), (533, 628), (722, 817)]
COL0, STEP, HALF = 130, 191.2, 78


def main(src=SRC):
    OUT.mkdir(parents=True, exist_ok=True)
    sheet = Image.open(src).convert("RGB")
    for i, bid in enumerate(IDS):
        y0, y1 = ROWS[i // 8]
        cx = round(COL0 + STEP * (i % 8))
        crop = sheet.crop((cx - HALF, y0, cx + HALF, y1))
        square(keep_main(cut(crop, (255, 255, 255), lo=8, hi=40)), 256).save(OUT / f"{bid}.png", optimize=True)
    print("wrote", len(IDS), "badges to", OUT)


if __name__ == "__main__":
    main(*sys.argv[1:2])
