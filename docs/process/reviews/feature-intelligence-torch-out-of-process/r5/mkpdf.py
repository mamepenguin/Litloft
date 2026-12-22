"""Make a multi-page image-only PDF (pages are mirrored, resized copies of existing pictures with a drawn line of
plain text "sample page N") inside the writable drive clone, so that the page-OCR job has pages to read.
usage (in the backend container): mkpdf.py OUT.pdf PAGES SKIP"""
import os, sys
from PIL import Image, ImageDraw, ImageOps
out, n, skip = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
src = "/app/drives/test_images/test_images"
files = sorted(f for f in os.listdir(src) if f.lower().endswith((".jpg", ".jpeg", ".png")))
pages = []
for f in files[skip::max(1, len(files) // (n * 3))]:
    if len(pages) >= n: break
    try:
        im = Image.open(os.path.join(src, f)); im.load()
        if im.width * im.height > 12_000_000 or min(im.size) < 64: continue
        im = ImageOps.mirror(im.convert("RGB")); im.thumbnail((1240, 1754))
        d = ImageDraw.Draw(im)
        for k in range(6): d.text((20, 20 + 24 * k), "sample page %d line %d of plain text for reading" % (len(pages) + 1, k + 1), fill=(0, 0, 0))
        pages.append(im)
    except Exception as e:
        print("skip", f, e)
pages[0].save(out, save_all=True, append_images=pages[1:], resolution=150.0)
print("pages", len(pages), "bytes", os.path.getsize(out))
