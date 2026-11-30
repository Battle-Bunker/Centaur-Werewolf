"""Mock of the roles gallery and of small in-game chips with the recommended presentation (sheets/7-gallery-mock.webp):
the art inside a printed keyline frame drawn by the UI (not baked in), a name banner in the role's ink colour, and a
team pip. Both themes. Uses the B+ pilot avatars; Caladea stands in for Fraunces."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from PIL import Image, ImageDraw, ImageFont
from palette import tones
from colour import hex2rgb
import re
HERE = os.path.dirname(__file__)
src = open(os.path.join(HERE, "../../../../shared/roles.ts")).read()
TEAM = dict(re.findall(r'\bid: "([a-z]+)", name: "[^"]+", (?:of: "[a-z]+", )?team: "([a-z]+)"', src))
NAME = dict(re.findall(r'\bid: "([a-z]+)", name: "([^"]+)"', src))
PILOT = "werewolf,biter,tracker,eavesdropper,poacher,sage,moonsage,centaur,kindler,phoenix".split(",")
THEMES = {
    "parchment (day)": dict(bg="#efe6d1", card="#fffaf0", line="#b4a37b", ink="#1a241e", team={"werewolf": "#962a2a", "centaur": "#1d5737", "pyre": "#b1461b", "loner": "#b47b17"}),
    "deep forest (night)": dict(bg="#0b1712", card="#15281f", line="#3a5847", ink="#ece4cd", team={"werewolf": "#ef9191", "centaur": "#66c08f", "pyre": "#f08a5d", "loner": "#e4b452"}),
}
FD = os.path.join(HERE, "/usr/share/fonts/truetype/crosextra/Caladea-Bold.ttf")
fb = ImageFont.truetype(FD, 15); fs = ImageFont.truetype(FD, 12); fh = ImageFont.truetype(FD, 18)
T, G, COLS = 150, 14, 5
def tile(d, img, x, y, rid, th):
    field, ink, light = tones(rid)
    d.rectangle((x - 4, y - 4, x + T + 3, y + T + 28), fill=th["card"], outline=th["line"])
    img.paste(Image.open(os.path.join(HERE, f"../Bplus/{rid}.webp")).convert("RGB").resize((T, T), Image.LANCZOS), (x, y))
    d.rectangle((x, y + T, x + T - 1, y + T + 24), fill=ink)
    d.ellipse((x + 7, y + T + 8, x + 16, y + T + 17), fill=th["team"][TEAM[rid]], outline="#f7efdc")
    d.text((x + 22, y + T + 4), NAME[rid], fill="#f7efdc", font=fb)
W = 2 * (G + COLS * (T + G)) + G
rows = (len(PILOT) + COLS - 1) // COLS
H = 40 + rows * (T + 28 + G) + 130
img = Image.new("RGB", (W, H)); d = ImageDraw.Draw(img)
for k, (tname, th) in enumerate(THEMES.items()):
    ox = k * (W // 2)
    d.rectangle((ox, 0, ox + W // 2, H), fill=th["bg"])
    d.text((ox + G, 10), f"Roles gallery, {tname}", fill=th["ink"], font=fh)
    for i, rid in enumerate(PILOT):
        tile(d, img, ox + G + 4 + (i % COLS) * (T + G), 40 + (i // COLS) * (T + 28 + G), rid, th)
    y = 40 + rows * (T + 28 + G) + 4
    d.text((ox + G, y), "In play: 26 px round chips (journal, chat seals) and 18 px seat dots", fill=th["ink"], font=fs)
    for j, sz in enumerate((26, 18)):
        for i, rid in enumerate(PILOT):
            a = Image.open(os.path.join(HERE, f"../Bplus/{rid}.webp")).convert("RGB")
            a = a.crop((int(512 * .076), int(512 * .076), int(512 * .924), int(512 * .924))).resize((sz * 4, sz * 4), Image.LANCZOS)
            m = Image.new("L", (sz * 4, sz * 4), 0); ImageDraw.Draw(m).ellipse((0, 0, sz * 4 - 1, sz * 4 - 1), fill=255)
            cx, cy = ox + G + i * 40, y + 22 + j * 40
            img.paste(a.resize((sz, sz), Image.LANCZOS), (cx, cy), m.resize((sz, sz), Image.LANCZOS))
            d.ellipse((cx - 1, cy - 1, cx + sz, cy + sz), outline=th["line"])
img.save(os.path.join(HERE, "../sheets/7-gallery-mock.webp"), quality=90)
