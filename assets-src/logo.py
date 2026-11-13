"""Vice logo: a cut-out "ransom note" wordmark, built from real font outlines (no font needed to display it).
Run:  python logo.py <fonts_dir> <out_dir>      (needs `pip install fonttools`)
fonts_dir must hold Anton.ttf, AbrilFatface.ttf, Bungee.ttf, PermanentMarker.ttf (Google Fonts, OFL).
Writes vice-logo.svg (wordmark), vice-logo-mono.svg (single-ink version), vice-mark.svg (app icon / favicon).
"""
import math
import os
import random
import sys

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

FONTS, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
INK = "#16141d"
SCRAP = "#f3ede0"
YELLOW, PINK, BLUE, GREEN, RED = "#f7ff4a", "#ff4fa3", "#4fd8ff", "#5cff8a", "#e63a2e"

_cache = {}


def font(name):
    if name not in _cache:
        _cache[name] = TTFont(os.path.join(FONTS, name + ".ttf"))
    return _cache[name]


def glyph_path(fname, ch, height):
    """SVG path for one character scaled so its cap/x-height box is `height` tall, origin at the glyph's top-left."""
    f = font(fname)
    gs = f.getGlyphSet()
    gname = f.getBestCmap()[ord(ch)]
    bp = BoundsPen(gs)
    gs[gname].draw(bp)
    x0, y0, x1, y1 = bp.bounds
    s = height / (y1 - y0)
    sp = SVGPathPen(gs)
    # flip Y (font units are y-up), move the glyph box to (0,0)
    tp = TransformPen(sp, (s, 0, 0, -s, -x0 * s, y1 * s))
    gs[gname].draw(tp)
    return sp.getCommands(), (x1 - x0) * s, height


def scrap_polygon(w, h, rnd, jag=0.06):
    """An irregular, slightly torn rectangle around (0,0)-(w,h)."""
    pts = []
    j = lambda k: (rnd.random() - 0.5) * k
    pts.append((j(w * jag), j(h * jag)))
    # top edge with tiny tears
    for t in (0.33, 0.66):
        pts.append((w * t + j(w * 0.05), j(h * jag * 0.6)))
    pts.append((w + j(w * jag), j(h * jag)))
    pts.append((w + j(w * jag * 0.6), h * 0.5 + j(h * 0.05)))
    pts.append((w + j(w * jag), h + j(h * jag)))
    for t in (0.66, 0.33):
        pts.append((w * t + j(w * 0.05), h + j(h * jag * 0.6)))
    pts.append((j(w * jag), h + j(h * jag)))
    pts.append((j(w * jag * 0.6), h * 0.5 + j(h * 0.05)))
    return " ".join(f"{x:.1f},{y:.1f}" for x, y in pts)


LETTERS = [
    # char, font, letter colour, scrap colour, letter height, rotation, padding
    ("V", "Anton", INK, YELLOW, 150, -6.0, (22, 20)),
    ("I", "Bungee", INK, "#c9a57b", 104, 4.5, (20, 22)),
    ("C", "AbrilFatface", "#ffffff", PINK, 112, -2.5, (16, 18)),
    ("E", "Anton", RED, SCRAP, 138, 5.0, (20, 18)),
]


def wordmark(mono=False, seed=7):
    rnd = random.Random(seed)
    parts, x = [], 10.0
    maxh = 0
    for i, (ch, fname, fg, bg, h, rot, (px, py)) in enumerate(LETTERS):
        d, gw, gh = glyph_path(fname, ch, h)
        w, hh = gw + px * 2, gh + py * 2
        y = (200 - hh) / 2 + (rnd.random() - 0.5) * 10
        cx, cy = x + w / 2, y + hh / 2
        poly = scrap_polygon(w, hh, rnd)
        fill_bg = "none" if mono else bg
        fill_fg = "currentColor" if mono else fg
        stroke = ' stroke="currentColor" stroke-width="5" stroke-linejoin="round"' if mono else ""
        parts.append(
            f'<g transform="rotate({rot} {cx:.1f} {cy:.1f}) translate({x:.1f} {y:.1f})">'
            + ("" if mono else f'<polygon points="{poly}" fill="#000" opacity="0.38" transform="translate(7 8)"/>')
            + f'<polygon points="{poly}" fill="{fill_bg}"{stroke}/>'
            + f'<path d="{d}" fill="{fill_fg}" transform="translate({px} {py})"/>'
            + "</g>"
        )
        x += w - 6 + (rnd.random() * 6)
        maxh = max(maxh, hh)
    width = x + 14
    tape = "" if mono else (
        # a strip of translucent tape across V and I
        f'<g transform="rotate(-8 128 34)"><polygon points="70,22 190,16 192,44 72,50" fill="#f6eed2" opacity="0.62"/></g>'
    )
    return width, "".join(parts) + tape


def write(name, body, w, h, extra=""):
    with open(os.path.join(OUT, name), "w") as fh:
        fh.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:.0f} {h:.0f}" width="{w:.0f}" height="{h:.0f}" role="img" aria-label="Vice"{extra}><title>Vice</title>{body}</svg>\n')


w, body = wordmark()
write("vice-logo.svg", body, w, 210)
w2, body2 = wordmark(mono=True)
write("vice-logo-mono.svg", body2, w2, 210, ' fill="none" color="#16141d"')

# app icon / favicon: the yellow V scrap on the night-desk square, with a pink highlighter tick
d, gw, gh = glyph_path("Anton", "V", 300)
rnd = random.Random(3)
sw, sh = gw + 90, gh + 70
poly = scrap_polygon(sw, sh, rnd, 0.05)
ox, oy = (512 - sw) / 2, (512 - sh) / 2 + 6
poly2 = scrap_polygon(sw, sh, random.Random(9), 0.05)
mark = (
    '<rect width="512" height="512" rx="112" fill="#0e0d12"/>'
    f'<g transform="rotate(7 256 256) translate({ox + 16:.1f} {oy + 4:.1f})"><polygon points="{poly2}" fill="{PINK}"/></g>'
    f'<g transform="rotate(-6 256 256) translate({ox - 8:.1f} {oy:.1f})">'
    f'<polygon points="{poly}" fill="#000" opacity="0.45" transform="translate(12 14)"/>'
    f'<polygon points="{poly}" fill="{YELLOW}"/>'
    f'<path d="{d}" fill="{INK}" transform="translate(45 35)"/>'
    "</g>"
)
write("vice-mark.svg", mark, 512, 512)
print("wrote", os.listdir(OUT))


# ---------------------------------------------------------------- social share image (1200x630), text as outlines
def text_paths(fname, text, height, color, x, y, tracking=0.02):
    """Lay out `text` in one font as outlined paths; returns (svg, width). `height` = cap height."""
    f = font(fname)
    gs = f.getGlyphSet()
    cmap = f.getBestCmap()
    hmtx = f["hmtx"]
    cap = f["OS/2"].sCapHeight or f["head"].unitsPerEm * 0.7
    s = height / cap
    out, cx = [], x
    for ch in text:
        g = cmap.get(ord(ch))
        if not g:
            continue
        sp = SVGPathPen(gs)
        gs[g].draw(TransformPen(sp, (s, 0, 0, -s, cx, y + height)))
        out.append(f'<path d="{sp.getCommands()}" fill="{color}"/>')
        cx += hmtx[g][0] * s + height * tracking
    return "".join(out), cx - x


bg = '<rect width="1200" height="630" fill="#0e0d12"/>' + "".join(f'<path d="M{k} 0V630" stroke="#f3ede0" stroke-opacity="0.05"/>' for k in range(0, 1200, 30)) + "".join(f'<path d="M0 {k}H1200" stroke="#f3ede0" stroke-opacity="0.05"/>' for k in range(0, 630, 30))
lw, lbody = wordmark()
logo = f'<g transform="translate(70 70) scale(1.05)">{lbody}</g>'
t1, w1 = text_paths("Anton", "YOUR EXAM IS ALREADY", 62, "#f3ede0", 74, 340)
t2, w2 = text_paths("Anton", "IN YOUR PAST PAPERS.", 62, INK, 90, 432)
swipe = f'<path d="M74 424 L{100 + w2:.0f} 418 L{106 + w2:.0f} 506 L80 510 Z" fill="{YELLOW}" transform="rotate(-1.2 300 460)"/>'
t3, _ = text_paths("PermanentMarker", "every question read. a real study book. mocks.", 26, PINK, 80, 548, 0.0)
with open(os.path.join(OUT, "og.svg"), "w") as fh:
    fh.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630">{bg}{logo}{t1}{swipe}{t2}{t3}</svg>\n')
print("wrote og.svg")
