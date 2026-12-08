"""Cut the header menu icons out of their source picture as transparent PNGs (no labels).

    python -I build/header_icons.py <header-icons.jpg>

Writes build/static/badges/nav-<name>.png (served at /badges/nav-<name>.png), used by build/static/header.js.
All icons keep their relative size: each sits centred on the same square canvas.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))  # badges.py, also under python -I

from PIL import Image

from badges import OUT, bg_of, cut  # noqa: E402

# name: (x from, x to) in the 2000x667 source; every icon lies between y 195 and 350 (labels start below).
ICONS = {
    "home": (55, 205), "network": (258, 390), "tools": (462, 580), "learn": (640, 782), "jobs": (840, 967),
    "chat": (1028, 1170), "prc": (1236, 1352), "bell": (1445, 1562), "me": (1650, 1765), "more": (1840, 1938),
}
TOP, BOTTOM, SIDE, SIZE = 195, 350, 156, 96


def main(src):
    OUT.mkdir(parents=True, exist_ok=True)
    img = Image.open(src).convert("RGB")
    for name, (x0, x1) in ICONS.items():
        crop = img.crop((x0, TOP, x1, BOTTOM))
        icon = cut(crop, bg_of(crop), lo=8, hi=48)
        icon = icon.crop(icon.getchannel("A").point(lambda v: 255 if v > 10 else 0).getbbox())
        canvas = Image.new("RGBA", (SIDE, SIDE), (0, 0, 0, 0))
        canvas.paste(icon, ((SIDE - icon.width) // 2, (SIDE - icon.height) // 2), icon)
        canvas.resize((SIZE, SIZE), Image.LANCZOS).save(OUT / f"nav-{name}.png", optimize=True)
    print("wrote", len(ICONS), "header icons to", OUT)


if __name__ == "__main__":
    main(sys.argv[1])
