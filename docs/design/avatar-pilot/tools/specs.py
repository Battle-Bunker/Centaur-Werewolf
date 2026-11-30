"""Per-role avatar specs: colour name, subject + pose, key prop (the one thing the spot ink may land on), and how it is
told from its look-alikes. `python3 specs.py` prints the guide's role table (hex values and nearest colours come from
palette.py, so the table never drifts from the palette)."""
import sys, os, re, itertools
sys.path.insert(0, os.path.dirname(__file__))
from palette import FIELD, TWINS, tones
from colour import hex2rgb, rgb2lab, de2000

# id: (colour name, subject and pose, key prop, told apart from)
SPEC = {
  # Werewolf team: the pack
  "werewolf": ("signal red", "wolf-man bust, dead front, symmetrical, ears up, fangs bared", "eyes (gold)", "the only frontal, symmetrical bust in the deck"),
  "biter": ("hot coral red", "wolf in profile mid-lunge, a rising diagonal, jaws gaping", "teeth (ivory)", "diagonal leap vs the Werewolf's frontal bust; lighter, pinker field"),
  "tracker": ("rust", "lean wolf in profile, nose to the ground, long and horizontal", "trail of paw prints (ivory)", "the only low horizontal wolf; Biter rises, Werewolf faces you"),
  "eavesdropper": ("rose", "wolf-man head in profile pressed to a tall door, one huge ear", "keyhole (gold)", "the door's vertical bar at one edge; pale rose field"),
  "moonthief": ("raspberry", "wolf on its hind legs tiptoeing away, a full moon disc tucked under one arm", "the moon (ivory)", "the round disc; upright wolf (Tracker is low, Biter airborne)"),
  "glamour": ("magenta", "wolf-woman bust in three-quarter view holding up an oval hand mirror that shows a smiling human face", "mirror glass (ivory)", "mirror held to its OWN face (Mirage holds a mask out at something else)"),
  "mirage": ("pale pink", "wolf-man at full length holding a theatre mask out at arm's length over a standing card", "the mask (ivory)", "arm and mask reach AWAY from the body; lightest wolf field"),
  "stalkinghorse": ("dusty terracotta", "a flat cut-out horse screen on two legs, a wolf's bushy tail showing beneath it", "the screen's painted eye (ivory)", "a horse shape that is not a centaur: no human torso, flat board edge"),
  # Werewolf team: human allies
  "whisperer": ("plum", "hooded human in profile leaning in, a hand cupped at the mouth", "none (light tone only)", "human, cupped hand at the MOUTH (the Eavesdropper's is at the ear, and it is a wolf)"),
  "forger": ("orchid", "seated scribe in profile, an oversized quill raised mid-stroke over a scroll", "quill nib and ink line (gold)", "the long diagonal quill"),
  "counterfeiter": ("soft orchid", "crouching figure in a domino mask holding up a big round wax seal", "the seal (gold)", "the mask; the Signet shows a ringed hand, not a person"),
  "spooker": ("coral", "a figure under a billowing sheet, arms flung wide, sheet flaring like a ghost", "eye holes (ivory)", "the bell-shaped sheet; no visible limbs"),
  "wisp": ("lavender", "a teardrop of cold flame with a trailing tail and two eyes, hovering", "the flame core (ivory)", "no body at all: a single light shape; the Kindler's flame is held by a person"),
  "mistweaver": ("lilac", "hooded woman twirling a drop spindle, one long ribbon of mist spiralling from it", "the spindle whorl (ivory)", "the spiral ribbon"),
  "fogbank": ("grey mauve", "a low, wide cloud bank filling the lower half, two eyes peering out of it", "the eyes (gold)", "a horizontal cloud mass; the only formless subject besides the Wisp"),
  "poacher": ("hunter's brown", "crouching man in a slouch hat and long coat, game sack on his back, raising an open jaw trap", "the trap's teeth (ivory)", "the trap; human (the Tracker is a wolf); hat brim (the Cutpurse is bare-headed)"),
  "hush": ("violet", "hooded figure, finger to its lips, holding open shears in the other hand", "the shears (ivory)", "finger to lips plus shears; no light carried"),
  # Werewolf-team shadow twins: the original's pose, printed in negative, plus one emblem
  "moonsage": ("moonlit navy", "the Sage's exact pose, in negative", "a crescent moon on the lantern's chain (ivory)", "negative print; crescent instead of lantern"),
  "hollowsage": ("hollow near-black", "the Sage's exact pose, in negative; wolf ears push up the hood", "an unlit, empty lantern frame (no spot ink)", "the darkest field; ears in the hood; the lantern does not shine"),
  "duncentaur": ("dun brown", "the Centaur's exact pose, in negative; the horse tail is a bushy wolf tail", "the card (ivory)", "negative print on dun; wolf tail"),
  "paleherald": ("dusk violet", "the Herald's exact pose, in negative; the banner on the trumpet hangs torn", "trumpet bell (ivory)", "negative print; ragged banner"),
  "duskrustler": ("dusk plum", "the Rustler's exact pose, in negative; a wolf tail under the coat", "the lasso loop (ivory)", "negative print; wolf tail"),
  "strayherder": ("dark teal", "the Herder's exact pose, in negative; the one sheep is walking off out of frame", "the tally stick (ivory)", "negative print; sheep turned away"),
  "greyherder": ("grey", "the Herder's exact pose, in negative; a wolf-head pelt worn as a hood", "the tally stick (ivory)", "negative print on grey; pelt hood (it wakes with the pack)"),
  # Centaur team
  "centaur": ("leaf green", "centaur in profile, torso bowed, reaching down to a single card on the ground", "the card (ivory)", "bowed torso and the card (Chiron rears up with a bow)"),
  "sage": ("cobalt", "hooded elder in profile leaning forward, a lantern held out at arm's length, a staff behind", "the lantern (gold)", "the lantern held out; Moonsage is the same figure in negative"),
  "herald": ("sky blue", "figure in profile blowing a long straight trumpet raised at 45 degrees, a banner hanging from it", "trumpet bell (gold)", "the long diagonal trumpet"),
  "notary": ("periwinkle blue", "figure in a tall hat with a monocle, holding two cards fanned up to the eye", "the two cards (ivory)", "TWO cards held high (the Centaur's single card lies on the ground)"),
  "herder": ("teal", "shepherd with a crook, one sheep at their feet, notching a tally stick", "the tally stick (ivory)", "crook plus sheep"),
  "rustler": ("chartreuse", "figure on foot swinging a lasso loop overhead", "the loop (ivory)", "the big loop above the head"),
  "farrier": ("steel", "smith with a hammer raised over an anvil, a horseshoe on the anvil", "the horseshoe (gold)", "anvil block plus raised hammer"),
  "cutpurse": ("jade", "bare-headed figure on tiptoe slicing the string of a dangling purse with a small knife", "the knife blade (ivory)", "dangling purse; bare head (the Poacher wears a hat)"),
  "pickpocket": ("mint", "figure on tiptoe dipping a long hand into the pocket of a coat hung on a peg", "none (light tone only)", "the empty hanging coat"),
  "drifter": ("aqua", "wanderer walking, a bundle on a stick over one shoulder", "none (light tone only)", "bundle on a stick; mid-stride"),
  "latecomer": ("sage-grey green", "figure in a nightcap hurrying, shielding a guttering candle", "the candle flame (gold)", "the nightcap's drooping point"),
  "sentry": ("periwinkle", "guard standing square with a tall spear and a round shield, head turned to look sideways", "shield boss (ivory)", "vertical spear plus round shield"),
  "chiron": ("petrol blue", "bearded centaur rearing up on its hind legs, drawing a bow at the sky", "the arrowhead (ivory)", "rearing and upward bow (the Centaur bows down)"),
  "signet": ("pale ice blue", "a raised hand wearing a large signet ring, a sealed letter behind it", "the seal (gold)", "a hand, not a person; the Counterfeiter wears a mask"),
  "gleaner": ("wheat lime", "figure stooping to gather wheat stalks, a basket on the hip", "the wheat ears (gold)", "the basket and wheat sheaf"),
  "echo": ("sea glass", "two identical figures facing each other, one solid and one in outline only", "none (light tone only)", "the doubled, mirrored figure"),
  "drover": ("deep green", "the Spooker's exact pose, in negative; the sheet is a drover's cloak and a goad is raised", "the goad tip (ivory)", "negative print; the Centaur-team twin of a wolf-team card"),
  # Pyre
  "phoenix": ("flame orange", "phoenix rising, wings up in a V, a tail of flame tongues", "the eye (ivory)", "the only symmetrical V of wings"),
  "kindler": ("amber", "hooded figure kneeling in profile, blowing on a flame cupped in both hands", "the flame (ivory on amber)", "kneeling, flame held close to the face"),
  "lure": ("yellow", "figure holding a long rod, a small glowing lantern dangling from its line like bait", "the dangling light (gold or ivory by contrast)", "the long rod and hanging bait"),
  "falsewitness": ("bronze", "figure with right palm raised taking an oath, the other hand behind its back with crossed fingers", "the crossed fingers (ivory)", "the raised open palm"),
  "embercarrier": ("ember red-orange", "figure running, an ember pot swinging from a chain", "the ember (gold)", "running stride plus swinging pot"),
  "heavyhand": ("umber", "burly figure bringing an oversized fist down on a table", "none (light tone only)", "the huge fist"),
  "heir": ("pale gold", "child holding up one large phoenix feather", "the feather (ivory)", "small figure, single big feather"),
  # Loners
  "cuckoo": ("olive", "cuckoo perched on the rim of a nest, one large egg inside", "the egg (ivory)", "bird plus nest (the Oxpecker sits on an ox)"),
  "oxpecker": ("cocoa", "small bird perched on the horn of a big ox head in profile", "the bird's eye (ivory)", "the ox head's horns"),
}

def table():
    labs = {r: rgb2lab(hex2rgb(h)) for r, h in FIELD.items()}
    src = open(os.path.join(os.path.dirname(__file__), "../../../../shared/roles.ts")).read()
    team = dict(re.findall(r'\bid: "([a-z]+)", name: "[^"]+", (?:of: "[a-z]+", )?team: "([a-z]+)"', src))
    name = dict(re.findall(r'\bid: "([a-z]+)", name: "([^"]+)"', src))
    out = ["| Role | Team | Field (ink) | Subject and pose | Key prop (spot ink) | Nearest colours (ΔE00) | Told apart by |", "|---|---|---|---|---|---|---|"]
    for r, (cname, subj, prop, apart) in SPEC.items():
        f, ink, _ = tones(r)
        near = sorted((de2000(labs[r], labs[o]), o) for o in FIELD if o != r)[:2]
        out.append(f"| **{name.get(r, r)}**{' (twin)' if r in TWINS else ''} | {team.get(r, '?')} | {cname} `{f}` (`{ink}`) | {subj} | {prop} | " +
                   ", ".join(f"{name.get(o, o)} {d:.0f}" for d, o in near) + f" | {apart} |")
    return "\n".join(out)

if __name__ == "__main__":
    missing = set(FIELD) - set(SPEC)
    if missing: print("no spec for:", missing, file=sys.stderr)
    print(table())
