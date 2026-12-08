"""Cut the badge and reaction artwork out of its source pictures as transparent PNGs, without labels.

    python -I build/badges.py <founder.jpg> <reactions.jpg>

Writes build/static/badges/*.png (served at /badges/<name>.png). The 12 member badges come from the
badge sheet already in the site (asset b5454d6e687dfa2c.webp, 896x1200, 3 columns x 4 rows); the founder
badge and the six reactions come from the two pictures given on the command line.

The cream or white background is removed with a colour-to-alpha pass limited to the background that
touches the edge of each crop, so soft glows and shadows stay as semi-transparent colour and light
parts inside a badge stay solid.
"""
import sys
from collections import deque
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
OUT = HERE / "static" / "badges"
SHEET = HERE.parent / "dist" / "public" / "assets" / "b5454d6e687dfa2c.webp"

# Member badges in the order of BADGES in the Members page (row by row on the sheet).
SHEET_IDS = ["founding", "first", "active", "solution", "solver", "resource",
             "field", "mentor", "champion", "expert", "verified", "builder"]
# Each row's band, above its labels (y from, y to).
SHEET_ROWS = [(8, 258), (300, 545), (590, 822), (900, 1138)]
SHEET_COLS = [(0, 299), (299, 598), (598, 896)]

# The feed reactions now come from build/reactions7.py (7 icons); run it after this script.
REACTIONS = ["like", "celebrate", "support", "love", "insightful", "funny"]


def cut(img, bg, lo=10, hi=58):
    """Return an RGBA copy of img with the edge-connected background made transparent."""
    img = img.convert("RGB")
    w, h = img.size
    px = img.load()
    dist = [[max(abs(c - b) for c, b in zip(px[x, y], bg)) for x in range(w)] for y in range(h)]
    seen = [[False] * w for _ in range(h)]
    q = deque()
    for x in range(w):
        q.extend([(x, 0), (x, h - 1)])
    for y in range(h):
        q.extend([(0, y), (w - 1, y)])
    while q:
        x, y = q.popleft()
        if seen[y][x] or dist[y][x] >= hi:
            continue
        seen[y][x] = True
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < h and not seen[ny][nx]:
                q.append((nx, ny))
    out = Image.new("RGBA", (w, h))
    op = out.load()
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            if not seen[y][x]:
                # Solid, unless it borders the background region (anti-aliased edge).
                op[x, y] = (r, g, b, 255)
                continue
            a = min(1.0, max(0.0, (dist[y][x] - lo) / (hi - lo)))
            if a <= 0:
                op[x, y] = (0, 0, 0, 0)
                continue
            # Un-mix the background so the edge colour is right on any page colour.
            c = [min(255, max(0, round((v - (1 - a) * k) / a))) for v, k in zip((r, g, b), bg)]
            op[x, y] = (*c, round(a * 255))
    return out


def keep_main(img, only_largest=False):
    """Drop stray bits (a neighbour's edge, a scrap of label): keep the largest shape, and unless
    only_largest, any smaller shape (sparkles) whose centre lies inside the largest one's box."""
    w, h = img.size
    a = img.getchannel("A").load()
    label = [[0] * w for _ in range(h)]
    comps = []
    for y0 in range(h):
        for x0 in range(w):
            if a[x0, y0] <= 20 or label[y0][x0]:
                continue
            n = len(comps) + 1
            q, pts = deque([(x0, y0)]), []
            label[y0][x0] = n
            while q:
                x, y = q.popleft()
                pts.append((x, y))
                for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                    if 0 <= nx < w and 0 <= ny < h and not label[ny][nx] and a[nx, ny] > 20:
                        label[ny][nx] = n
                        q.append((nx, ny))
            xs, ys = [p[0] for p in pts], [p[1] for p in pts]
            comps.append((len(pts), min(xs), min(ys), max(xs), max(ys)))
    if not comps:
        return img
    big = max(range(len(comps)), key=lambda i: comps[i][0])
    _, bx0, by0, bx1, by1 = comps[big]
    keep = {big + 1}
    if not only_largest:
        for i, (_, x0, y0, x1, y1) in enumerate(comps):
            cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
            if bx0 <= cx <= bx1 and by0 <= cy <= by1:
                keep.add(i + 1)
    out = img.copy()
    op = out.load()
    for y in range(h):
        for x in range(w):
            if a[x, y] > 0 and label[y][x] not in keep:
                # faint pixels (label 0) next to a kept shape stay; everything else goes
                if label[y][x] or not any(label[ny][nx] in keep for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)) if 0 <= nx < w and 0 <= ny < h):
                    op[x, y] = (0, 0, 0, 0)
    return out


def circle_only(img):
    """Reaction icons are round: find the circle around the middle of the crop and clear the rest
    (the edges of the neighbouring circles), with a soft anti-aliased rim."""
    w, h = img.size
    a = img.getchannel("A").load()
    mx = w // 2
    col = [y for y in range(h) if a[mx, y] > 200]
    top, bottom = col[0], col[-1]
    cy = (top + bottom) / 2
    x0 = x1 = mx
    while x0 > 0 and a[x0 - 1, round(cy)] > 200:
        x0 -= 1
    while x1 < w - 1 and a[x1 + 1, round(cy)] > 200:
        x1 += 1
    cx, r = (x0 + x1) / 2, min((bottom - top), (x1 - x0)) / 2
    out = img.copy()
    op = out.load()
    for y in range(h):
        for x in range(w):
            d = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5
            k = min(1.0, max(0.0, r + 0.5 - d))
            R, G, B, A = op[x, y]
            op[x, y] = (R, G, B, round(A * k))
    return out


def square(img, size, pad=0.04):
    box = img.getchannel("A").point(lambda v: 255 if v > 10 else 0).getbbox()
    img = img.crop(box)
    side = round(max(img.size) * (1 + 2 * pad))
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    canvas.paste(img, ((side - img.width) // 2, (side - img.height) // 2), img)
    return canvas.resize((size, size), Image.LANCZOS)


def bg_of(img):
    w, h = img.size
    pts = [img.getpixel(p) for p in ((2, 2), (w - 3, 2), (2, h - 3), (w - 3, h - 3))]
    return tuple(round(sum(p[i] for p in pts) / len(pts)) for i in range(3))


def main(founder_path, reactions_path):
    OUT.mkdir(parents=True, exist_ok=True)
    sheet = Image.open(SHEET).convert("RGB")
    for i, bid in enumerate(SHEET_IDS):
        (x0, x1), (y0, y1) = SHEET_COLS[i % 3], SHEET_ROWS[i // 3]
        crop = sheet.crop((x0, y0, x1, y1))
        square(keep_main(cut(crop, bg_of(crop))), 256).save(OUT / f"{bid}.png", optimize=True)

    founder = Image.open(founder_path).convert("RGB")
    crop = founder.crop((90, 50, 934, 850))  # above the "Founder" label
    square(keep_main(cut(crop, bg_of(crop))), 256).save(OUT / "founder.png", optimize=True)

    sheet2 = Image.open(reactions_path).convert("RGB")
    step = sheet2.width / 6
    for i, k in enumerate(REACTIONS):
        crop = sheet2.crop((round(i * step), 70, round((i + 1) * step), 444))  # above the labels
        square(circle_only(cut(crop, bg_of(crop), lo=6, hi=40)), 128, pad=0.02).save(OUT / f"react-{k}.png", optimize=True)
    print("wrote", len(list(OUT.glob("*.png"))), "files to", OUT)


if __name__ == "__main__":
    main(*sys.argv[1:3])
