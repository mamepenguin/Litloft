"""Synthetic pictures that contain text. usage: mkpics_synth.py OUTDIR [N=30]
Deterministic (seeded). The largest is 1600x1200. No library files are read."""
import os, random, sys
from PIL import Image, ImageDraw, ImageFont

out = sys.argv[1]; n = int(sys.argv[2]) if len(sys.argv) > 2 else 30
os.makedirs(out, exist_ok=True)
rnd = random.Random(20261222)
WORDS = ("meeting schedule invoice report project summary table notes budget plan review "
         "design update status monthly weekly order number total amount delivery address "
         "price list item quantity date time room floor station platform exit entrance "
         "open closed sale discount menu today special welcome information service").split()
FONT = "/System/Library/Fonts/Helvetica.ttc"
SIZES = [(1600, 1200), (1280, 960), (1024, 768), (800, 600), (1200, 800), (640, 480)]
for i in range(n):
    w, h = (1600, 1200) if i == 0 else rnd.choice(SIZES)
    bg = tuple(rnd.randint(200, 255) for _ in range(3))
    im = Image.new("RGB", (w, h), bg)
    d = ImageDraw.Draw(im)
    for _ in range(rnd.randint(2, 6)):
        x0, y0 = rnd.randint(0, w - 50), rnd.randint(0, h - 50)
        d.rectangle([x0, y0, x0 + rnd.randint(40, w // 2), y0 + rnd.randint(30, h // 3)],
                    outline=tuple(rnd.randint(60, 180) for _ in range(3)), width=rnd.randint(1, 4))
    y = 20
    while y < h - 60:
        size = rnd.choice([28, 36, 44, 56, 72])
        font = ImageFont.truetype(FONT, size)
        line = " ".join(rnd.choice(WORDS) for _ in range(rnd.randint(2, 6))) + " %d" % rnd.randint(1, 9999)
        d.text((rnd.randint(10, 80), y), line, fill=tuple(rnd.randint(0, 60) for _ in range(3)), font=font)
        y += int(size * 1.5)
    im.save(os.path.join(out, "r5pic%03d.jpg" % i), quality=88)
print("made", n)
