"""Acceptance tests for a set of avatars (docs/design/avatars.md, "Acceptance checklist").

usage: python3 check.py 'path/{id}.png' id1,id2,... [--palette]   (--palette: also test field colour, contrast, safe area)
Prints a table per role and the set's nearest-neighbour confusion distances.
"""
import sys, os, itertools
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from PIL import Image
from scipy import ndimage
from colour import hex2rgb, CVD
from palette import FIELD, TWINS

def lab(a):
    a = a.astype(float) / 255
    a = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    M = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = a @ M.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)

def cvd(a, kind):
    x = a.astype(float) / 255; x = np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)
    y = (x @ np.array(CVD[kind]).T).clip(0, 1)
    return (255 * np.where(y <= 0.0031308, 12.92 * y, 1.055 * y ** (1 / 2.4) - 0.055)).astype(np.uint8)

def load(path, s):
    im = Image.open(path).convert("RGB"); w, h = im.size; m = min(w, h)
    return np.asarray(im.crop(((w - m) // 2, (h - m) // 2, (w - m) // 2 + m, (h - m) // 2 + m)).resize((s, s), Image.LANCZOS))

def round_mask(s, r=0.5 / 1.18):
    y, x = np.mgrid[:s, :s] + 0.5 - s / 2
    return (x ** 2 + y ** 2) <= (r * s) ** 2

def confusion(thumbs, ids, mode):
    """Gist distance: each 32 px thumbnail is area-averaged to 8x8 (what survives a glance or a blur), round-cropped as
    the 18-30 px chips show it, and compared cell by cell (mean CIE76). Per-pixel comparison at full resolution would
    reward noise: two busy pictures differ everywhere yet read as the same mush."""
    m = round_mask(8, 0.5)
    L = {}
    for i in ids:
        t = np.asarray(Image.fromarray(thumbs[i]).resize((8, 8), Image.BOX))
        if mode == "deutan": t = cvd(t, "deutan")
        l = lab(t)
        if mode == "grey": l = l[..., :1]
        L[i] = l[m]
    d = {(a, b): float(np.sqrt(((L[a] - L[b]) ** 2).sum(-1)).mean()) for a, b in itertools.combinations(ids, 2)}
    return d

def detail(img128):
    """Share of pixels on a strong lightness edge at 128 px: how busy the picture is."""
    l = ndimage.gaussian_filter(lab(img128)[..., 0], 0.7)
    g = np.hypot(ndimage.sobel(l, 0), ndimage.sobel(l, 1)) / 8
    return float((g > 6).mean())

def ncolours(img128, share=0.02, merge=12):
    """Distinct colours covering the picture: median-cut to 16, drop those under 2%, merge any within dE 12 (grain)."""
    q = Image.fromarray(ndimage.median_filter(img128, size=(3, 3, 1))).quantize(colors=16, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    counts = np.bincount(np.asarray(q).ravel(), minlength=16) / q.size[0] / q.size[1]
    pal = np.array(q.getpalette()[:48]).reshape(16, 3).astype(np.uint8)
    keep = [lab(pal[i][None, None])[0, 0] for i in np.argsort(-counts) if counts[i] >= share]
    groups = []
    for c in keep:
        if all(np.sqrt(((c - g) ** 2).sum()) >= merge for g in groups): groups.append(c)
    return len(groups)

def per_role(path, rid):
    big = load(path, 256); small = load(path, 128)
    out = {"detail": detail(small), "colours": ncolours(small)}
    if rid in FIELD:
        f = lab(np.array([[hex2rgb(FIELD[rid])]], np.uint8))[0, 0]
        l = lab(big)
        corner = np.median(np.concatenate([l[:12, :12].reshape(-1, 3), l[:12, -12:].reshape(-1, 3), l[-12:, :12].reshape(-1, 3)]), 0)
        out["field_dE"] = float(np.sqrt(((corner - f) ** 2).sum()))
        de = np.sqrt(((l - f) ** 2).sum(-1)); fig = de > 15
        out["figure_share"] = float(fig.mean())
        out["contrast"] = float(np.median(np.abs(l[..., 0][fig] - f[0]))) if fig.any() else 0.0
        out["in_circle"] = float(fig[round_mask(256, 0.44)].sum() / max(1, fig.sum()))
        band = np.zeros_like(fig); band[32:224] = True   # a 4:3 landscape tile shows the middle 75% of the height
        out["in_4x3"] = float(fig[band].sum() / max(1, fig.sum()))
    return out

def main():
    tpl, ids = sys.argv[1], sys.argv[2].split(",")
    ids = [i for i in ids if os.path.exists(tpl.format(id=i))]
    rows = {i: per_role(tpl.format(id=i), i) for i in ids}
    keys = list(next(iter(rows.values())).keys())
    print("role".ljust(14) + "".join(k.rjust(13) for k in keys))
    for i, r in rows.items(): print(i.ljust(14) + "".join((f"{r[k]:.2f}" if isinstance(r[k], float) else str(r[k])).rjust(13) for k in keys))
    thumbs = {i: load(tpl.format(id=i), 32) for i in ids}
    for mode in ("colour", "grey", "deutan"):
        d = confusion(thumbs, ids, mode)
        worst = sorted(d.items(), key=lambda kv: kv[1])[:3]
        nn = [min(v for (a, b), v in d.items() if i in (a, b)) for i in ids]
        print(f"32px {mode:7s} nearest-neighbour distance: min {min(nn):5.1f}  mean {np.mean(nn):5.1f}   closest: " + ", ".join(f"{a}/{b} {v:.1f}" for (a, b), v in worst))
    if "--palette" in sys.argv:
        masks = {}
        for i in ids:
            f = lab(np.array([[hex2rgb(FIELD[i])]], np.uint8))[0, 0]
            masks[i] = np.sqrt(((lab(load(tpl.format(id=i), 32)) - f) ** 2).sum(-1)) > 15
        sd = {(a, b): 1 - (masks[a] & masks[b]).sum() / max(1, (masks[a] | masks[b]).sum()) for a, b in itertools.combinations(ids, 2)}
        dd = confusion(thumbs, ids, "deutan")
        risky = sorted((v, k) for k, v in dd.items() if v < 20)
        print("pairs a deuteranope separates weakly by colour (gist < 20) and their silhouette distance (1 - IoU at 32 px, need >= 0.5):")
        for v, (a, b) in risky: print(f"   {a}/{b}: colour {v:.1f}, silhouette {sd[(a, b)]:.2f}{'  FAIL' if sd[(a, b)] < 0.5 else ''}")
        print(f"most similar silhouettes: " + ", ".join(f"{a}/{b} {v:.2f}" for (a, b), v in sorted(sd.items(), key=lambda kv: kv[1])[:3]))
    print(f"mean detail {np.mean([r['detail'] for r in rows.values()]):.3f}  mean colours {np.mean([r['colours'] for r in rows.values()]):.1f}")

if __name__ == "__main__":
    main()
