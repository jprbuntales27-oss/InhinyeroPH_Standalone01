"""Site-wide pastel theme.

The site's colours are written out directly in thousands of places (main page, framed pages, tool sheets, build/static
files), so the theme is applied at build time: every listed colour is swapped for its pastel counterpart in every text
file split.py writes. Change a colour here and rebuild; nothing else needs editing.

The palette: lavender-mist surfaces, soft periwinkle accent, plum-grey ink, mint / apricot / coral for status colours.
Accents that carry white text keep at least 4.5:1 contrast (e.g. #5d6bc9 on white text = 4.6:1), so buttons and links
stay readable. Already-soft colours (pastel badge backgrounds, cream warnings) and the dark-mode backgrounds are left
as they are.
"""
import hashlib
import re

# Old colour -> pastel colour. Keys are lower-case #rrggbb.
HEX = {
    # Neutrals: page, lines, text
    "#f5f5f7": "#f3f0fb",  # page background
    "#fafafc": "#f9f7fe",
    "#fafafa": "#f9f7fe",
    "#f2f2f7": "#f3f0fa",
    "#e8e8ed": "#e8e2f5",  # hairlines, soft fills
    "#e5e7eb": "#e9e4f3",
    "#d2d2d7": "#dcd5ea",  # borders
    "#1d1d1f": "#2d2a3e",  # ink
    "#161617": "#252233",
    "#424245": "#4a4660",  # body text
    "#6e6e73": "#6c6880",  # secondary text
    "#86868b": "#7d7892",  # muted text

    # Accent: blue -> periwinkle
    "#0071e3": "#5d6bc9",
    "#0066cc": "#5563c0",
    "#0062c5": "#4e5bb5",
    "#0062c4": "#4e5bb5",
    "#005dbb": "#4a56ad",
    "#2997ff": "#8f9cf0",
    "#e8f2ff": "#e9e8ff",  # selected / soft accent fill
    "#edf5ff": "#eeedff",
    "#f2f7fe": "#f3f2ff",
    "#c5dfff": "#d4d8fb",
    "#dce8f8": "#e2e3f8",
    "#6ea8e6": "#9aa6ec",
    "#2f6fb0": "#5a64b8",

    # Status colours: softer, still clearly distinct
    "#ff9500": "#f2a65a",  # orange -> apricot
    "#ff3b30": "#e06c75",  # red -> coral
    "#d70015": "#c4505a",
    "#34c759": "#5cbf8a",  # green -> mint

    # Tool calculation sheets: navy -> dusty indigo, steel greys -> lavender greys
    "#16243a": "#34315a",
    "#344b70": "#5a5f99",
    "#2b4059": "#4c4f82",
    "#28466f": "#50579a",
    "#203149": "#3d3d6b",
    "#23354b": "#403f70",
    "#cfd5de": "#d9d4e8",
    "#e6ebf2": "#ebe7f4",
    "#9aa6b6": "#a39fba",
    "#56606e": "#5e5a74",
    "#596579": "#5f5b7a",
    "#52657b": "#5c5a7c",
    "#bcc5cc": "#c9c3da",
    "#263341": "#5a5f99",  # calculation-sheet section bars (--iph-slate)

    # Remaining blue / grey tints
    "#f2f7fd": "#f3f2ff",
    "#f0f6ff": "#f1f0ff",
    "#edf4fc": "#efeefd",
    "#d8eaff": "#e0e0fb",
    "#a9caef": "#c4c9f3",
    "#275083": "#4f558f",
    "#005b9e": "#4a56ad",
    "#0059b3": "#4a56ad",
    "#e5ebf3": "#ebe7f4",
    "#f8f9fb": "#f9f7fd",
    "#f8f8fa": "#f9f7fd",
    "#525258": "#57536b",

    # build/static (Messages, feed, header, connections)
    "#0a84ff": "#8190e0",  # Messages bubble gradient
    "#0077ed": "#5563c0",  # button hover
    "#eaf3ff": "#ecebff",
    "#f2f2f5": "#f3f0fa",
    "#f0f0f3": "#f1eef8",  # their chat bubbles
    "#ececf1": "#ece8f5",
    "#e6e6eb": "#e7e2f2",
    "#c7c7cc": "#cfc8de",
    "#3a3a3c": "#423e55",
    "#e41e3f": "#e06c84",  # unread badges -> rose
}

# rgba()/rgb() channel triples, written without spaces.
RGB = {
    "0,113,227": "93,107,201",
    "29,29,31": "45,42,62",
    "134,134,139": "125,120,146",
    "245,245,247": "243,240,251",
    "255,149,0": "242,166,90",
    "255,59,48": "224,108,117",
    "52,199,89": "92,191,138",
    "20,30,50": "52,49,90",
}

_HEX_RE = re.compile(r"#([0-9a-fA-F]{6})(?![0-9a-fA-F])")
_RGB_RE = re.compile(r"(rgba?\(\s*)(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})")

# Changes whenever the palette changes, so cache-busting versions change too.
SIGNATURE = hashlib.sha256(repr((sorted(HEX.items()), sorted(RGB.items()))).encode()).hexdigest()[:10]


def recolor(text: str) -> str:
    text = _HEX_RE.sub(lambda m: HEX.get("#" + m.group(1).lower(), m.group(0)), text)

    def rgb(m):
        key = f"{m.group(2)},{m.group(3)},{m.group(4)}"
        return m.group(1) + RGB[key] if key in RGB else m.group(0)

    return _RGB_RE.sub(rgb, text)


TEXT_EXT = (".html", ".css", ".js", ".mjs", ".svg")
