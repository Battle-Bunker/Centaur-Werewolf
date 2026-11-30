"""Renders the palette (field / ink / light per role), in colour and as a deuteranope sees it: ../palette.png"""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from PIL import Image, ImageDraw, ImageFont
from colour import hex2rgb, simulate
from palette import FIELD, TWINS, tones
from shared_roles import role_ids
F = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 11)
import re
src = open(os.path.join(os.path.dirname(__file__), "../../../../shared/roles.ts")).read()
team = dict(re.findall(r'\bid: "([a-z]+)", name: "[^"]+", (?:of: "[a-z]+", )?team: "([a-z]+)"', src))
order = [r for t in ("werewolf", "centaur", "pyre", "loner") for r in FIELD if team.get(r) == t]
W, cell = 1300, 52
cols = 10
img = Image.new("RGB", (W, 40 + ((len(order) + cols - 1) // cols) * (cell * 2 + 40)), "#efe6d1"); d = ImageDraw.Draw(img)
d.text((10, 10), "Avatar palette: field (big), ink and light (dots); bottom strip = deuteranope simulation. Order: Werewolf team, Centaur team, Pyre, loners.", fill="#1a241e", font=F)
for i, r in enumerate(order):
    x = 10 + (i % cols) * 128; y = 40 + (i // cols) * (cell * 2 + 40)
    f, ink, light = tones(r)
    d.rectangle((x, y, x + 110, y + cell), fill=f)
    d.ellipse((x + 8, y + 12, x + 36, y + 40), fill=ink); d.ellipse((x + 42, y + 12, x + 70, y + 40), fill=light)
    d.rectangle((x, y + cell, x + 110, y + cell + 20), fill=tuple(round(v) for v in simulate(hex2rgb(f), "deutan")))
    d.text((x, y + cell + 24), f"{r}{' (twin)' if r in TWINS else ''}", fill="#1a241e", font=F)
    d.text((x, y + cell + 38), f, fill="#4f5b52", font=F)
img.save(os.path.join(os.path.dirname(__file__), "../palette.png")); print("saved")
