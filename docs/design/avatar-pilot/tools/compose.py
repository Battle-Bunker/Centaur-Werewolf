"""Turns a generated source image into a finished avatar in the role's exact palette.

usage: python3 compose.py STYLE ROLE SRC.png OUT_BASENAME [--mirror]
  STYLE A: SRC is a black silhouette on white.         black -> ink, enclosed white holes -> light, rest -> field.
  STYLE B: SRC is a black/white linocut on mid grey.   black -> ink, white -> light, grey -> field.
  STYLE C: SRC is a colour illustration on one flat background colour; the background (flood-filled from the edges)
           is replaced by the exact field colour and the figure is kept.
  Shadow twins (palette.TWINS) are printed in negative: ink and light trade places on a dark field.
Every style then gets the shared finish: auto-fit into the safe circle, the shared paper grain, 512 px WebP + PNG.
"""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage
from colour import hex2rgb
from palette import tones, TWINS, ACCENT, spot

S = 512           # output size
SAFE_R = 0.44     # radius (fraction of the side) of the circle a round, 1.18x-zoomed crop still shows
INSIDE = 0.90     # share of the figure that must sit inside that circle
MAX_SIDE = 0.86   # the figure's bounding box may not exceed this share of the side

def grain(seed=11):
    """The ONE paper grain every avatar shares (seeded, so identical across the gallery)."""
    rng = np.random.default_rng(seed)
    n = rng.normal(0, 1, (S, S)); n = ndimage.gaussian_filter(n, 0.8) * 0.6 + ndimage.gaussian_filter(rng.normal(0, 1, (S, S)), 6) * 2.2
    return 1 + 0.035 * n / n.std()

def fit(layers, mask):
    """Scale/translate all layers (HxW arrays at source res) so the figure mask meets SAFE_R/INSIDE/MAX_SIDE."""
    ys, xs = np.nonzero(mask)
    y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
    cy, cx = (y0 + y1) / 2, (x0 + x1) / 2
    side = max(y1 - y0, x1 - x0)
    best = None
    for frac in np.arange(MAX_SIDE, 0.4, -0.01):
        k = frac * S / side
        dy, dx = (ys - cy) * k, (xs - cx) * k
        if np.mean(dy ** 2 + dx ** 2 <= (SAFE_R * S) ** 2) >= INSIDE: best = k; break
    k = best or 0.4 * S / side
    H = mask.shape[0]
    if y1 >= H - 3:  # a bust cut by the source's bottom edge stays cut by the avatar's bottom edge
        cy = H - S / 2 / k
    out = []
    for L in layers:
        im = Image.fromarray(L)
        box = (int(cx - S / 2 / k), int(cy - S / 2 / k), int(cx + S / 2 / k), int(cy + S / 2 / k))
        crop = im.crop(box) if L.ndim == 2 else edge_pad(im, box)
        out.append(np.asarray(crop.resize((S, S), Image.LANCZOS)))
    return out, k

def edge_pad(im, box):
    """Crop that may run past the source: pads with the source's edge colour (for colour layers)."""
    a = np.asarray(im); pad = int(max(0, -box[0], -box[1], box[2] - a.shape[1], box[3] - a.shape[0])) + 2
    a = np.pad(a, ((pad, pad), (pad, pad), (0, 0)), mode="edge")
    return Image.fromarray(a).crop(tuple(v + pad for v in box))

def remove_frames(ink):
    lab, n = ndimage.label(ink)
    H, W = ink.shape
    for i, sl in enumerate(ndimage.find_objects(lab), 1):
        h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
        area = (lab[sl] == i).sum()
        if (h > 0.8 * H and w > 0.8 * W and area < 0.25 * h * w) or area < 0.00005 * H * W:
            ink[lab == i] = False
    return ink

def main():
    style, role, src, out = sys.argv[1:5]
    img = Image.open(src).convert("RGB")
    if "--mirror" in sys.argv: img = img.transpose(Image.FLIP_LEFT_RIGHT)
    a = np.asarray(img).astype(float); g = a.mean(axis=2)
    field, ink, light = (np.array(hex2rgb(h), float) for h in tones(role))
    twin = role in TWINS
    if twin: ink, light = light, ink  # print in negative
    if style in "AB":
        if style == "A":
            inkm = remove_frames(g < 110)
            filled = ndimage.binary_fill_holes(inkm)
            lightm = filled & ~inkm
            lightm = ndimage.binary_opening(lightm, iterations=1)
            figure = filled
        else:
            bg = np.median(np.concatenate([g[:8].ravel(), g[-8:].ravel(), g[:, :8].ravel(), g[:, -8:].ravel()]))
            inkm = remove_frames(g < bg * 0.45)
            lightm = g > bg + (255 - bg) * 0.5
            figure = ndimage.binary_fill_holes(ndimage.binary_closing(inkm | lightm, iterations=3))
            lightm &= figure
        # soft edges: blur masks slightly before compositing
        layers, k = fit([(inkm * 255).astype(np.uint8), (lightm * 255).astype(np.uint8), (figure * 255).astype(np.uint8)], figure)
        mi, ml = (ndimage.gaussian_filter(L.astype(float) / 255, 0.6)[..., None] for L in layers[:2])
        rgb = field * (1 - mi - ml).clip(0, 1) + ink * mi + light * ml
        if "--spot" in sys.argv and role in ACCENT:
            # the prop: light areas that survive an opening (blobs: lamp panes, flame, moon, card), not thin carved lines
            prop = ndimage.binary_opening(layers[1] > 127, iterations=3)
            prop = ndimage.binary_dilation(prop, iterations=1) & (layers[1] > 127)
            mp = ndimage.gaussian_filter(prop.astype(float), 0.6)[..., None]
            rgb = rgb * (1 - mp) + np.array(hex2rgb(spot(role)), float) * mp
    else:  # C
        edge = np.concatenate([a[:6].reshape(-1, 3), a[-6:].reshape(-1, 3), a[:, :6].reshape(-1, 3), a[:, -6:].reshape(-1, 3)])
        bgc = np.median(edge, axis=0)
        near = np.sqrt(((a - bgc) ** 2).sum(axis=2)) < 48
        lab, _ = ndimage.label(near)
        border_ids = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
        bgm = np.isin(lab, list(border_ids))
        bgm = ndimage.binary_opening(bgm, iterations=2, border_value=1)
        figure = ~bgm
        layers, k = fit([np.asarray(img), (figure * 255).astype(np.uint8)], figure)
        fig_rgb = layers[0].astype(float); mf = ndimage.gaussian_filter(layers[1].astype(float) / 255, 0.7)[..., None]
        rgb = fig_rgb * mf + field * (1 - mf)
    rgb = rgb * grain()[..., None]
    res = Image.fromarray(rgb.clip(0, 255).astype(np.uint8))
    res.save(out + ".png"); res.save(out + ".webp", quality=86, method=6)
    print(out, f"scale {k:.3f}")

if __name__ == "__main__":
    main()
