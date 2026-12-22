"""Make N new pictures (distinct bytes: mirrored, resized copies of existing pictures) inside the writable drive clone.
usage (in the backend container): mkpics.py OUTDIR N SKIP   - sources are the first N+SKIP pictures under /app/drives/test_images/test_images, taken with a stride."""
import os, sys
from PIL import Image, ImageOps
out, n, skip = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
src = "/app/drives/test_images/test_images"
files = sorted(f for f in os.listdir(src) if f.lower().endswith((".jpg", ".jpeg", ".png")))
os.makedirs(out, exist_ok=True)
made = 0
for f in files[skip::max(1, len(files) // (n * 3))]:
    if made >= n: break
    try:
        im = Image.open(os.path.join(src, f)); im.load()
        if im.width * im.height > 12_000_000 or min(im.size) < 64: continue
        im = ImageOps.mirror(im.convert("RGB"))
        if skip: im = im.crop((0, 0, im.width - (skip % 5 + 1), im.height))
        im.thumbnail((1024, 1024))
        im.save(os.path.join(out, "p%03d.jpg" % (skip + made)), quality=88)
        made += 1
    except Exception as e:
        print("skip", f, e)
print("made", made)
