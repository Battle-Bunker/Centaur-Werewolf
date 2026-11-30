"""Nudge the palette apart: keeps every role within a small box around its anchor colour (hue +-12 deg, L* +-6,
chroma +-10, never above 60) and hill-climbs on the smallest CIEDE2000 distance between any two roles, under the guide's rules
(originals L* > 42, twins L* < 38, >= 10 from every page background). Prints a new FIELD block to paste into palette.py.
Usage: python3 spread.py [iterations]"""
import itertools, math, random, sys, os
sys.path.insert(0, os.path.dirname(__file__))
from colour import hex2rgb, rgb2hex, rgb2lab, lab2rgb, de2000, simulate
from palette import FIELD, TWINS, BACKGROUNDS

random.seed(7)
CMAX = 60  # printed-ink ceiling: CIELAB chroma above this reads as screen neon next to the parchment UI
def lch(h):
    L, a, b = rgb2lab(hex2rgb(h)); return [L, math.hypot(a, b), math.degrees(math.atan2(b, a)) % 360]
def tohex(c):
    L, C, H = c; return rgb2hex(lab2rgb((L, C * math.cos(math.radians(H)), C * math.sin(math.radians(H)))))
def ingamut(c):
    L, C, H = c; rgb = lab2rgb((L, C * math.cos(math.radians(H)), C * math.sin(math.radians(H))))
    return all(-0.5 <= v <= 255.5 for v in rgb)
anchor = {r: lch(h) for r, h in FIELD.items()}
for v in anchor.values(): v[1] = min(v[1], CMAX - 4)
cur = {r: list(v) for r, v in anchor.items()}
bgl = [rgb2lab(hex2rgb(h)) for h in BACKGROUNDS.values()]
def lab(c): return rgb2lab(hex2rgb(tohex(c)))
def score(cs):
    labs = {r: lab(c) for r, c in cs.items()}
    d = sorted(de2000(labs[a], labs[b]) for a, b in itertools.combinations(cs, 2))
    dt = sorted(de2000(rgb2lab(simulate(hex2rgb(tohex(cs[a])), "deutan")), rgb2lab(simulate(hex2rgb(tohex(cs[b])), "deutan"))) for a, b in itertools.combinations(cs, 2))
    return d[0] + 0.3 * d[1] + 0.2 * d[2] + 0.15 * dt[0] + 0.1 * dt[3]
def legal(r, c):
    a = anchor[r]
    if abs(c[0] - a[0]) > 6 or abs(c[1] - a[1]) > 10 or c[1] < 4 or c[1] > CMAX: return False
    if min(abs(c[2] - a[2]), 360 - abs(c[2] - a[2])) > 12: return False
    if (r in TWINS and c[0] > 38) or (r not in TWINS and c[0] < 42): return False
    if not ingamut(c): return False
    l = lab(c); return all(de2000(l, b) >= 10 for b in bgl)
for r in cur:  # make the start legal
    tries = 0
    while not legal(r, cur[r]) and tries < 5000:
        a = anchor[r]; cur[r] = [a[0] + random.uniform(-6, 6), max(5, a[1] + random.uniform(-10, 10)), a[2] + random.uniform(-12, 12)]
        tries += 1
    if not legal(r, cur[r]): print("cannot legalise", r, file=sys.stderr)
best = score(cur)
N = int(sys.argv[1]) if len(sys.argv) > 1 else 3000
for it in range(N):
    labs = {r: lab(c) for r, c in cur.items()}
    worst = sorted((de2000(labs[a], labs[b]), a, b) for a, b in itertools.combinations(cur, 2))[:4]
    r = random.choice([x for _, a, b in worst for x in (a, b)])
    old = cur[r]; new = [old[0] + random.gauss(0, 2), old[1] + random.gauss(0, 3), (old[2] + random.gauss(0, 3)) % 360]
    if not legal(r, new): continue
    cur[r] = new; s = score(cur)
    if s >= best: best = s
    else: cur[r] = old
print("FIELD = {")
for r in FIELD: print(f'    "{r}": "{tohex(cur[r])}",')
print("}")
