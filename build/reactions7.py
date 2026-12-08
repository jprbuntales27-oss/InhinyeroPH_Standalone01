"""Cut the seven feed reactions out of build/art/reactions-7.jpg as round transparent PNGs.

    python -I build/reactions7.py

Writes build/static/badges/react-<key>.png (128 px). The keys keep their old names so reactions
already saved keep their meaning: like = Like, celebrate = Appreciate, support = Support,
love = Love, insightful = Brilliant, eureka = Eureka!, funny = Smile.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from PIL import Image
from badges import cut, circle_only, square, OUT

HERE = Path(__file__).resolve().parent
SRC = HERE / "art" / "reactions-7.jpg"
# Circle spans along x on the picture (1672x941); every circle spans y 293..485.
KEYS = [("like", 76, 265), ("celebrate", 300, 487), ("support", 522, 709), ("love", 742, 931),
        ("insightful", 964, 1154), ("eureka", 1188, 1376), ("funny", 1407, 1596)]

img = Image.open(SRC).convert("RGB")
for key, x0, x1 in KEYS:
    cx = (x0 + x1) // 2
    crop = img.crop((cx - 112, 280, cx + 112, 500))
    square(circle_only(cut(crop, (255, 255, 255), lo=6, hi=40)), 128, pad=0.02).save(OUT / f"react-{key}.png", optimize=True)
print("wrote", len(KEYS), "reaction icons to", OUT)
