#!/usr/bin/env python3
"""
Cut role silhouettes out of a generated grid image and write each as a clean single-path SVG.

    python3 tools/extract.py                # every grid in GRIDS
    python3 tools/extract.py grid13         # one grid

A grid is a PNG of black silhouettes on white laid out in rows x cols cells (see GRIDS). For each cell:
threshold, drop grid divider lines, keep the components whose centre lies in the cell, close thin white gaps
(internal detail lines), fill holes (all of them, or those under a size), crop to the figure and trace it with potrace
into one <path>. The SVG's viewBox is the figure's tight box; the card component decides placement and colour.
Output: src/cards/silhouettes/<role>.svg and source/png/<role>.png (the cleaned bitmap, for checking).
"""
import sys, pathlib
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
import potrace

HERE = pathlib.Path(__file__).resolve().parent.parent
ROOT = HERE.parent.parent.parent
SRC = HERE / "source"
OUT = ROOT / "src" / "cards" / "silhouettes"

# grid file -> (rows, cols, [role per cell, row-major; None = unused])
GRIDS = {
    "grid01": (2, 2, ["werewolf", "centaur", "sage", "phoenix"]),
    "grid02": (2, 2, ["biter", "tracker", None, "eavesdropper"]),  # glamour: grid14
    "grid03": (2, 2, [None, "stalkinghorse", "mirage", "whisperer"]),
    "grid04": (2, 2, ["forger", "spooker", "wisp", "mistweaver"]),
    "grid05": (2, 2, [None, "poacher", None, None]),  # fogbank, hush: grid15; counterfeiter: grid14
    "grid06": (2, 2, ["herald", "notary", "rustler", "farrier"]),
    "grid07": (2, 2, ["cutpurse", None, "drifter", "herder"]),  # pickpocket: grid15
    "grid08": (2, 2, ["latecomer", "sentry", "chiron", None]),  # signet: grid14
    "grid09": (2, 2, ["gleaner", None, "drover", "kindler"]),  # echo: grid15
    "grid10": (2, 2, ["lure", "falsewitness", "embercarrier", "heavyhand"]),
    "grid11": (2, 2, ["heir", "cuckoo", "oxpecker", "moonsage"]),
    "grid12": (2, 2, ["hollowsage", "duncentaur", "paleherald", "duskrustler"]),
    "grid13": (2, 3, ["strayherder", "greyherder", None, "moonthief", "_back", None]),
    "grid14": (2, 2, [None, "counterfeiter", "glamour", None]),  # signet: grid15  # redraws: the first ones lost their meaning once filled solid
    "grid15": (2, 3, ["hush", "pickpocket", "echo", "signet", "fogbank", None]),  # redraws asked for by the owner
    "grid16": (2, 2, ["wrangler", None, None, None]),
    "grid17": (2, 3, ["ostler", "nomad", "stablemate", None, "denkeeper", "stalwart"]),
    "grid18": (2, 3, ["apprentice", "bellwether", "whelp", "outrider", "strayoutrider", "turncoat"]),
    "grid19": (2, 2, ["sire", "keeneye", "sleeper", "yokemate"]),
    "grid20": (2, 2, ["stargazer", "dewreader", "brumby", "nightmare"]),
    "grid21": (2, 2, ["groom", "torchbearer", "yearling", "mule"]),
    "grid22": (1, 2, ["warder", "moonstruck"]),
}
# Per-role options. fill: "all" fills every hole; a number fills holes smaller than that share of the figure's box.
OPTS = {
    "rustler": {"fill": 0.004}, "mistweaver": {"fill": 0.004}, "duskrustler": {"fill": 0.004},
    "drover": {"fill": 0.004}, "embercarrier": {"fill": 0.01}, "signet": {"close": 0.03},
    "sire": {"fill": 0.004, "close": 0.004}, "keeneye": {"fill": 0.004}, "groom": {"fill": 0.0, "close": 0.004}, "warder": {"close": 0.004},
    "sleeper": {"fill": 0.004, "close": 0.006},
}
WORK = 400  # trace size in px (longest side)


def disk(r):
    y, x = np.ogrid[-r:r + 1, -r:r + 1]
    return x * x + y * y <= r * r


def clean_cell(mask, opts):
    ys, xs = np.nonzero(mask)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    fig = mask[y0:y1, x0:x1]
    h, w = fig.shape
    scale = WORK / max(h, w)
    img = Image.fromarray((fig * 255).astype(np.uint8)).resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.LANCZOS)
    fig = np.array(img) > 127
    pad = 16
    fig = np.pad(fig, pad)
    r = max(1, round(opts.get("close", 0.014) * WORK))
    fig = ndi.binary_closing(fig, structure=disk(r))
    holes = ndi.binary_fill_holes(fig) & ~fig
    lab, n = ndi.label(holes)
    lim = opts.get("fill", 0.12)
    area = fig.shape[0] * fig.shape[1]
    for i in range(1, n + 1):
        if lim == "all" or (lab == i).sum() < lim * area:
            fig |= lab == i
    # drop specks
    lab, n = ndi.label(fig)
    sizes = ndi.sum(fig, lab, range(1, n + 1))
    for i, s in enumerate(sizes, 1):
        if s < 0.0015 * fig.sum():
            fig[lab == i] = False
    ys, xs = np.nonzero(fig)
    return fig[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def to_svg(fig):
    h, w = fig.shape
    bm = potrace.Bitmap(~fig)  # potracer traces the False pixels
    path = bm.trace(turdsize=12, alphamax=1.0, opticurve=True, opttolerance=0.8)
    parts = []
    f = lambda p: f"{p.x:.0f} {p.y:.0f}"
    for curve in path:
        parts.append(f"M{f(curve.start_point)}")
        for seg in curve.segments:
            if seg.is_corner:
                parts.append(f"L{f(seg.c)}L{f(seg.end_point)}")
            else:
                parts.append(f"C{f(seg.c1)} {f(seg.c2)} {f(seg.end_point)}")
        parts.append("Z")
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}"><path fill="#000" fill-rule="evenodd" d="{"".join(parts)}"/></svg>\n'


def run(name):
    rows, cols, roles = GRIDS[name]
    g = np.array(Image.open(SRC / f"{name}.png").convert("L"))
    mask = g < 110
    H, W = mask.shape
    lab, n = ndi.label(mask)
    objs = ndi.find_objects(lab)
    cells = {}
    for i, sl in enumerate(objs, 1):
        bh, bw = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
        fill = (lab[sl] == i).sum() / (bh * bw)
        if (bh > 0.4 * H or bw > 0.4 * W) and (min(bh, bw) < 15 or fill < 0.04):
            continue  # a divider line, or a cross of them
        if bh * bw < 30:
            continue
        cy, cx = (sl[0].start + sl[0].stop) / 2, (sl[1].start + sl[1].stop) / 2
        cell = int(cy // (H / rows)) * cols + int(cx // (W / cols))
        cells.setdefault(cell, []).append(i)
    (SRC / "png").mkdir(exist_ok=True)
    for c, role in enumerate(roles):
        if not role or c not in cells:
            continue
        m = np.isin(lab, cells[c])
        fig = clean_cell(m, OPTS.get(role, {}))
        Image.fromarray((~fig * 255).astype(np.uint8)).save(SRC / "png" / f"{role}.png")
        dest = OUT / f"{role}.svg"
        dest.write_text(to_svg(fig))
        print(f"{name}: {role} {fig.shape[1]}x{fig.shape[0]} -> {dest.name} ({dest.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    for name in sys.argv[1:] or GRIDS:
        run(name)
