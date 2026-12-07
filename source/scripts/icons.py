# Generates PWA icons (no external assets)
from PIL import Image, ImageDraw, ImageFilter
import math, os, sys
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
S = 1024
def make(maskable=False):
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    bg = Image.new('RGBA', (S, S))
    px = bg.load()
    for y in range(S):
        for x in range(S):
            d = math.hypot(x - S * 0.5, y - S * 0.38) / (S * 0.75)
            t = min(1, d)
            r = int(0x16 * (1 - t) + 0x05 * t); g = int(0x3a * (1 - t) + 0x0c * t); b = int(0x86 * (1 - t) + 0x22 * t)
            px[x, y] = (r, g, b, 255)
    mask = Image.new('L', (S, S), 0)
    md = ImageDraw.Draw(mask)
    if maskable: md.rectangle([0, 0, S, S], fill=255)
    else: md.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=255)
    im.paste(bg, (0, 0), mask)
    d = ImageDraw.Draw(im)
    sc = 0.78 if maskable else 1.0
    cx, base = S / 2, S * (0.5 + 0.3 * sc)
    # floodlit pitch glow
    glow = Image.new('RGBA', (S, S), (0, 0, 0, 0)); gd = ImageDraw.Draw(glow)
    gd.ellipse([cx - 330 * sc, base - 70 * sc, cx + 330 * sc, base + 70 * sc], fill=(255, 210, 63, 90))
    glow = glow.filter(ImageFilter.GaussianBlur(40)); im.alpha_composite(glow)
    d = ImageDraw.Draw(im)
    # stumps
    w, h, gap = 54 * sc, 430 * sc, 46 * sc
    for k in (-1, 0, 1):
        x0 = cx + k * (w + gap) - w / 2
        d.rounded_rectangle([x0, base - h, x0 + w, base], radius=w / 2, fill=(246, 242, 232, 255))
    # bails
    by = base - h - 26 * sc
    for k in (-1, 1):
        bx = cx + k * (w + gap) / 2
        d.rounded_rectangle([bx - (w + gap) / 2 + 8 * sc, by, bx + (w + gap) / 2 - 8 * sc, by + 24 * sc], radius=12 * sc, fill=(255, 210, 63, 255))
    # ball flying in
    r = 118 * sc; bx, byy = cx + 210 * sc, base - h - 150 * sc
    trail = Image.new('RGBA', (S, S), (0, 0, 0, 0)); td = ImageDraw.Draw(trail)
    for i in range(14):
        a = 140 - i * 10
        td.ellipse([bx + i * 26 * sc - r * (1 - i * 0.05), byy - i * 16 * sc - r * (1 - i * 0.05), bx + i * 26 * sc + r * (1 - i * 0.05), byy - i * 16 * sc + r * (1 - i * 0.05)], fill=(255, 255, 255, max(0, a // 3)))
    trail = trail.filter(ImageFilter.GaussianBlur(8)); im.alpha_composite(trail)
    d = ImageDraw.Draw(im)
    d.ellipse([bx - r, byy - r, bx + r, byy + r], fill=(204, 31, 45, 255))
    d.arc([bx - r * 0.6, byy - r * 0.97, bx + r * 0.6, byy + r * 0.97], 95, 265, fill=(255, 236, 210, 255), width=int(10 * sc))
    d.ellipse([bx - r * 0.55, byy - r * 0.7, bx - r * 0.1, byy - r * 0.3], fill=(255, 255, 255, 60))
    return im
for name, size, mk in [('icon-512.png', 512, False), ('icon-192.png', 192, False), ('maskable-512.png', 512, True), ('apple-touch-icon.png', 180, True), ('favicon-64.png', 64, False)]:
    make(mk).resize((size, size), Image.LANCZOS).save(os.path.join(out, name))
print('icons ok')
