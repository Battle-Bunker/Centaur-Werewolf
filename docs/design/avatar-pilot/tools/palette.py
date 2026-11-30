"""The avatar palette: one field colour per role, plus derived ink and highlight tones.

Run `python3 palette.py` to validate it against the guide's colour tests (docs/design/avatars.md, "Colour tests").
Edit FIELD to add a role; the validator tells you whether the new colour is far enough from every other role.
"""
import itertools, sys, os
sys.path.insert(0, os.path.dirname(__file__))
from colour import hex2rgb, rgb2hex, rgb2lab, lab2rgb, de2000, simulate

# role id -> field hex. Shadow twins (and the Drover) take a DARK field (L* <= 40); every other role a light-to-mid one.
FIELD = {
    # Werewolf team, the pack (beasts): reds, roses, magentas
    "werewolf":      "#c2453e",  # signal red
    "biter":         "#e75b71",  # hot red, lighter than the Werewolf (the bite), separated by silhouette + lightness
    "tracker":       "#ae5217",  # rust, toward orange (the trail)
    "eavesdropper":  "#ff94ad",  # rose
    "moonthief":     "#944f5a",  # raspberry/wine
    "glamour":       "#b73681",  # magenta (disguise)
    "mirage":        "#fccfe6",  # pale pink, the Glamour's sibling
    "stalkinghorse": "#af8079",  # dusty terracotta (a decoy, pack but not a wolf)
    # Werewolf team, human allies: plums, orchids, mauves
    "whisperer":     "#836984",  # plum
    "forger":        "#b260bb",  # orchid-wine (the quill)
    "counterfeiter": "#d58dca",  # soft orchid, the Forger's sibling
    "spooker":       "#ff9b87",  # coral (stampede)
    "wisp":          "#d6bdff",  # lavender glow
    "mistweaver":    "#9780e7",  # lilac
    "fogbank":       "#a596a9",  # grey mauve (fog)
    "poacher":       "#825a48",  # hunter's brown (a coat and a game bag)
    "hush":          "#685da3",  # violet (silence)
    # Werewolf-team shadow twins: dark fields named by their colour word
    "moonsage":      "#002f76",  # moonlit indigo (twin of Sage)
    "hollowsage":    "#2a2330",  # hollow near-black (twin of Sage)
    "duncentaur":    "#554527",  # dun brown (twin of Centaur)
    "paleherald":    "#4f3a64",  # dusk violet; "pale": its figure is the palest in the deck (twin of Herald)
    "duskrustler":   "#651d43",  # dusk plum (twin of Rustler)
    "strayherder":   "#004b51",  # dark teal (twin of Herder)
    "greyherder":    "#414a51",  # grey (twin of Herder, wakes with the pack)
    # Centaur team: greens, teals, blues
    "centaur":       "#50973f",  # leaf green
    "sage":          "#0d64bb",  # cobalt (seer)
    "herald":        "#36b2fa",  # sky blue (seer, proclaims)
    "notary":        "#5786d9",  # slate-periwinkle (seer, sealed report)
    "herder":        "#2a9a96",  # teal (seer, counts)
    "rustler":       "#96be5e",  # chartreuse
    "farrier":       "#818a95",  # steel
    "cutpurse":      "#1b8561",  # jade
    "pickpocket":    "#6dc896",  # mint
    "drifter":       "#78c4d7",  # aqua
    "latecomer":     "#7b9d84",  # spruce
    "sentry":        "#98adf3",  # periwinkle
    "chiron":        "#1882a6",  # petrol blue
    "signet":        "#c4d4e4",  # pale ice blue (the seal)
    "gleaner":       "#cffba3",  # wheat-lime
    "echo":          "#b3dcd0",  # sea glass
    "drover":        "#2f5c36",  # Centaur twin of the Spooker: dark field, deep green
    # Pyre: oranges, ambers, golds
    "phoenix":       "#ea8a2e",  # flame orange
    "kindler":       "#deb24e",  # amber
    "lure":          "#fee97c",  # yellow
    "falsewitness":  "#b1831c",  # bronze
    "embercarrier":  "#db6e48",  # ember red-orange
    "heavyhand":     "#89744d",  # umber
    "heir":          "#fed7ab",  # pale gold
    # Loners
    "cuckoo":        "#91913e",  # olive
    "oxpecker":      "#766e6a",  # cocoa
}

# Spot inks: the ONLY colours besides a role's own field/ink/light. One per avatar, on its key prop (lamp, flame, moon,
# card, eyes). Shared across the deck so the gallery reads as one print run. Roles without an entry use their light tone.
SPOT = {"gold": "#f2c14e", "ivory": "#f7efdc"}
# Roles whose key prop takes a spot ink, and the ink it means (gold: light, fire, eyes; ivory: moon, paper, steel, teeth).
# If the preferred ink is within dE00 20 of the field it would vanish (gold flame on amber), so the other ink is used.
ACCENT = {"werewolf": "gold", "biter": "ivory", "tracker": "ivory", "eavesdropper": "gold", "poacher": "ivory",
          "sage": "gold", "moonsage": "ivory", "centaur": "ivory", "kindler": "gold", "phoenix": "gold"}

def spot(role):
    f = rgb2lab(hex2rgb(FIELD[role]))
    want = SPOT[ACCENT[role]]
    if de2000(rgb2lab(hex2rgb(want)), f) >= 20: return want
    return next(h for h in SPOT.values() if h != want)

TWINS = {"moonsage", "hollowsage", "duncentaur", "paleherald", "duskrustler", "strayherder", "greyherder", "drover"}
BACKGROUNDS = {"parchment": "#efe6d1", "card": "#fffaf0", "night": "#0b1712", "night-card": "#15281f"}

def tones(role):
    """field, ink (the figure) and light (highlights / the figure of a twin) for a role."""
    f = rgb2lab(hex2rgb(FIELD[role])); L, a, b = f
    if role in TWINS:
        light = lab2rgb((min(92, L + 52), a * 0.45, b * 0.45))
        ink = lab2rgb((max(6, L - 14), a * 0.8, b * 0.8))
    else:
        ink = lab2rgb((max(10, L - 40), a * 0.85, b * 0.85))
        light = lab2rgb((min(95, L + 30), a * 0.35, b * 0.35))
    return FIELD[role], rgb2hex(ink), rgb2hex(light)

def check(verbose=True, min_de=12.0, min_cvd=6.0, min_bg=8.0):
    labs = {r: rgb2lab(hex2rgb(h)) for r, h in FIELD.items()}
    ok = True
    pairs = sorted(((de2000(labs[a], labs[b]), a, b) for a, b in itertools.combinations(FIELD, 2)))
    bad = [p for p in pairs if p[0] < min_de]
    if verbose:
        print(f"{len(FIELD)} roles. Closest pairs (dE00, need >= {min_de}):")
        for d, a, b in pairs[:8]: print(f"  {d:5.1f}  {a} / {b}{'   FAIL' if d < min_de else ''}")
    ok &= not bad
    for kind in ("deutan", "protan", "tritan"):
        sl = {r: rgb2lab(simulate(hex2rgb(h), kind)) for r, h in FIELD.items()}
        cp = sorted(((de2000(sl[a], sl[b]), a, b) for a, b in itertools.combinations(FIELD, 2)))
        n = sum(1 for p in cp if p[0] < min_cvd)
        if verbose: print(f"{kind}: {n} pairs under {min_cvd} (silhouette must separate these): " + ", ".join(f"{a}/{b} {d:.1f}" for d, a, b in cp[:6]))
    for name, h in BACKGROUNDS.items():
        bl = rgb2lab(hex2rgb(h))
        near = sorted((de2000(labs[r], bl), r) for r in FIELD)[:3]
        if verbose: print(f"vs {name} {h}: nearest " + ", ".join(f"{r} {d:.1f}" for d, r in near) + (" FAIL" if near[0][0] < min_bg else ""))
        ok &= near[0][0] >= min_bg
    for r, (L, _, _) in labs.items():
        if (r in TWINS) != (L <= 40):
            ok = False
            if verbose: print(f"  L* rule FAIL: {r} L*={L:.0f} ({'twin needs <= 40' if r in TWINS else 'original needs > 40'})")
    if verbose: print("PASS" if ok else "FAIL")
    return ok

if __name__ == "__main__":
    from shared_roles import role_ids  # noqa: E402  (optional cross-check, see below)
    missing = set(role_ids()) - set(FIELD); extra = set(FIELD) - set(role_ids())
    if missing or extra: print("roles missing a colour:", sorted(missing), " colours for unknown roles:", sorted(extra))
    sys.exit(0 if check() else 1)
