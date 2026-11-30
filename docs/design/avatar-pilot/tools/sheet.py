"""Contact sheets for avatar review.

usage: python3 sheet.py OUT.(png|webp) SIZE[,SIZE...] [--grey] [--blur] [--round] [--night] [--deutan] [LABEL=]TEMPLATE:ID[,ID...] ...
Each positional group is `path_template:ids`, where path_template contains {id} (e.g. public/art/{id}.webp).
Rows = groups (one per style), columns = ids, for each requested size. Paper-coloured background, like the day theme.
"""
import sys
from PIL import Image, ImageDraw, ImageFont, ImageOps, ImageFilter

args = sys.argv[1:]
out, sizes = args[0], [int(s) for s in args[1].split(",")]
flags = {a for a in args[2:] if a.startswith("--")}
groups = [a for a in args[2:] if not a.startswith("--")]
cols = None
for a in args:
    if a.startswith("--cols="): cols = int(a.split("=")[1])
grey, rnd, blur, night, deutan = "--grey" in flags, "--round" in flags, "--blur" in flags, "--night" in flags, "--deutan" in flags
bg = (11, 23, 18) if night else (239, 230, 209)
fg = (236, 228, 205) if night else (26, 36, 30)
try:
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 12)
except Exception:
    font = ImageFont.load_default()

def load(tpl, rid, s):
    im = Image.open(tpl.format(id=rid)).convert("RGB")
    w, h = im.size
    m = min(w, h); im = im.crop(((w-m)//2, (h-m)//2, (w-m)//2+m, (h-m)//2+m))
    im = im.resize((s, s), Image.LANCZOS)
    if blur: im = im.filter(ImageFilter.GaussianBlur(s/16))
    if grey: im = ImageOps.grayscale(im).convert("RGB")
    if deutan:
        import numpy as np, os
        sys.path.insert(0, os.path.dirname(__file__)); from check import cvd
        im = Image.fromarray(cvd(np.asarray(im), "deutan"))
    if rnd:
        mask = Image.new("L", (s*4, s*4), 0); ImageDraw.Draw(mask).ellipse((0, 0, s*4-1, s*4-1), fill=255)
        mask = mask.resize((s, s), Image.LANCZOS)
        b = Image.new("RGB", (s, s), bg); b.paste(im, (0, 0), mask); im = b
    return im

rows = []
for g in groups:
    label, _, rest = g.partition("=") if "=" in g.split(":")[0] else ("", "", g)
    tpl, ids = rest.rsplit(":", 1)
    rows.append((label, tpl, ids.split(",")))
pad, lab_w = 6, 110
blocks = []
for s in sizes:
    n = max(len(r[2]) for r in rows)
    W = lab_w + n * (s + pad) + pad
    H = len(rows) * (s + pad + (16 if s >= 64 else 0)) + pad + 18
    sheet = Image.new("RGB", (W, H), bg); d = ImageDraw.Draw(sheet)
    d.text((pad, 2), f"{s}px" + (" greyscale" if grey else "") + (" blurred" if blur else "") + (" round" if rnd else "") + (" deuteranope" if deutan else "") + (" night" if night else ""), fill=fg, font=font)
    y = 18 + pad
    for label, tpl, ids in rows:
        d.text((pad, y + s//2 - 6), label[:16], fill=fg, font=font)
        for i, rid in enumerate(ids):
            x = lab_w + pad + i * (s + pad)
            try: sheet.paste(load(tpl, rid, s), (x, y))
            except FileNotFoundError: d.rectangle((x, y, x+s, y+s), outline=fg)
            if s >= 64: d.text((x, y + s + 1), rid[:s//7], fill=fg, font=font)
        y += s + pad + (16 if s >= 64 else 0)
    blocks.append(sheet)
W = max(b.width for b in blocks); H = sum(b.height for b in blocks)
full = Image.new("RGB", (W, H), bg); y = 0
for b in blocks: full.paste(b, (0, y)); y += b.height
full.save(out, **({"quality": 88} if out.endswith(".webp") else {"optimize": True}))
print(out, full.size)
