# Character avatars: design guide

How every role's avatar (the square image in `public/art/<role>.webp`) should look, so that any two roles can be told
apart in a glance at thumbnail size, the 50 roles (and future ones) still read as one printed set, and the set sits
inside the site's almanac theme. This guide is written so a later session can make a fitting avatar for a NEW role
without having seen the conversation that produced it. The tools it refers to are in
[`avatar-pilot/tools/`](avatar-pilot/tools/); the pilot that tested it is in [`avatar-pilot/`](avatar-pilot/).

**Status.** Proposal with a tested pilot (10 roles x 4 styles). The live art in `public/art` is unchanged. The owner
picks a direction (section 12) before the full set is made.

---

## 1. The problem this solves

The current avatars are woodcut scenes: several figures, a forest, a moon, a cream frame, painted in the site's own
forest green and royal purple. At 150 px they are handsome; at the sizes the game mostly uses (18 to 30 px round chips in
the journal, chat seals, seat dots and plan chips; 44 to 64 px squares in the deck list and notices) they collapse into
the same dark green and purple mass. Measured on the pilot roles (section 10): an edge density of 0.37 (a third of the
picture is busy edge), about 8 distinct colours each, nearly all of them the same ones, and a "glance distance" between
neighbouring roles of 15 against 28 to 30 for the proposed styles. A Tracker, a Biter, a Poacher and an Eavesdropper
could not be told apart without the label.

![current art at 150, 64 and 32 px against the pilot styles](avatar-pilot/sheets/1-colour.webp)

## 2. The identification model

At thumbnail size a player reads an avatar in a fixed order, and each layer must work without the next:

1. **Colour (0.1 s, works at 12 px).** The flat field colour of the whole tile. It is the fastest cue and survives any
   blur, so every role owns one colour that is far from every other role's (section 3). It also tells, as a tendency,
   which side of the table a role is on: warm reds to violets for the Werewolf team, greens to blues for the Centaur
   team, oranges to golds for the Pyre, earth colours for loners.
2. **Silhouette (works at 24 to 32 px).** One subject in one characteristic pose that acts out the role's verb: the
   Tracker's nose to the ground, the Biter's lunge, the Eavesdropper's ear against a door. Silhouette is what separates
   roles whose colours are close for a colour-blind player, and what separates a role from its shadow twin.
3. **Detail (64 px and up).** Carved interior lines, the face, the gleam on the key prop. Detail is decoration and
   confirmation; nothing may depend on it.

The label (name banner) is the fourth layer and belongs to the UI, not the image.

## 3. Colour system

### 3.1 One field colour per role

Each role owns exactly one **field** colour: the flat background that fills the whole tile, edge to edge. From it two
tones are derived mechanically (`tones()` in [`palette.py`](avatar-pilot/tools/palette.py)):

- **ink**: the same hue, L* 40 lower, a little less chroma. The figure is printed in it (tone on tone, like a one-colour
  print on coloured stock).
- **light**: the same hue, L* 30 higher, desaturated. Carved lines and highlights.

Plus at most one **spot ink** shared by the whole deck (section 3.5). That is the entire palette of an avatar.
`palette.py` holds the 50 field colours; it is the single source of truth (the hex values in this guide's table are
generated from it).

### 3.2 Hue by team, as a tendency, not a code

| Side | Hue range | Lightness | Why |
|---|---|---|---|
| Werewolf team (23 roles) | reds, roses, magentas, plums, violets, lilacs; one brown (Poacher) | 42 to 88 | warm and dusky: the night side |
| Centaur team (19 roles) | greens, teals, blues, steels, periwinkles, lime | 42 to 88 | cool and open: the day side |
| Pyre (7) | oranges, ambers, yellows, bronze, umber | 45 to 88 | fire |
| Loners (2) | olive, cocoa | 45 to 55 | earth: belongs to no side |
| Shadow twins (8, any team) | dark versions of a colour named by the twin | 15 to 38 | the night print of the original (3.4) |

Team is a tendency because a strict code does not scale: the netgames cards make every wolf red, which works for 4
wolf roles but cannot give 23 Werewolf-team roles colours that are all at least ΔE00 12 apart. Lightness and chroma
carry the rest, and silhouette separates siblings.

**Does a team-leaning hue give away a hidden team?** No, and this is checked against how the game shows art: an avatar
is drawn only where the viewer is entitled to know the role (their own card, the result of a look, the public night
timetable, the deck list, the post-game log). A look at a twin that passes for its original (`looksAs`) shows the
ORIGINAL's art, a distorted look shows the wrong role's art, and a bitten player's card keeps its own art (the bite
binds to the seat, not the card). So the hue adds no information the name does not already carry. The one place to keep
in mind: if a future feature ever shows art for an unknown card (e.g. a "someone acted" animation), use the card back,
never a role's colour.

### 3.3 Minimum colour distance

Any two roles can share a deck (copy limits are 12 for every role), so the rule is pairwise over **all** roles:

- **Field to field: ΔE00 ≥ 12** (current palette: minimum 13.6, Poacher/Oxpecker).
- **Field to every page background: ΔE00 ≥ 10** (parchment `#efe6d1`, card `#fffaf0`, night `#0b1712`, night card
  `#15281f`), so no tile dissolves into either theme.
- **Chroma C* ≤ 60.** Above that a field reads as screen neon beside the printed-paper UI (the first spread of the
  palette went to C* 75 and looked like a candy shop; capping it is what makes the set feel printed).
- **Originals: field L* > 42.** Leaves room for an ink 40 darker. **Twins: L* < 38** (3.4).

`python3 docs/design/avatar-pilot/tools/palette.py` checks all of these and lists the closest pairs.
To add a role: pick an anchor colour by the hue table and by meaning, add it to `FIELD`, run the checker; if it fails,
run `spread.py` (a small constrained search that nudges colours within ±12° hue, ±6 L*, ±10 C* of their anchors to
maximise the smallest distance), review the diff, and keep the anchors' meaning.

### 3.4 Siblings, shadow twins and duplicates

- **Siblings** (Forger and Counterfeiter; Glamour and Mirage; Mistweaver and Fogbank; Kindler and its Pyre variants)
  sit next to each other in hue and differ by lightness and by silhouette. They must still pass the 12 rule.
- **Shadow twins** (Moonsage, Hollow Sage, Dun Centaur, Pale Herald, Dusk Rustler, Stray Herder, Grey Herder, and the
  Centaur-team Drover) are printed **in negative**: the original's exact silhouette in a LIGHT tint on a DARK field
  (L* < 38). The holder sees at once "this is the Sage's action, but not the Sage". Rules:
  1. Make the twin by transforming the ORIGINAL's silhouette image (section 8), never by drawing it fresh: a fresh draw
     changes the pose (the pilot's first Moonsage faced the other way and stooped differently).
  2. Swap exactly one emblem. A twin that counts as a Werewolf shows a wolf trait (ears in the hood, a wolf's tail);
     an ally twin shows its name (the Moonsage's crescent for the Sage's lantern).
  3. Its field is a dark colour named by its colour word where it has one (moon navy, dun, dusk, grey, hollow
     near-black).
  Value inversion is what separates a twin from its original in greyscale and for colour-blind players; it was
  measured as the most reliable cue in the pilot (silhouette overlap with the original is high by design: 0.42).
- **Duplicates** (several copies of one role in a deck) use the same image. Nothing to do, except that a fan of three
  identical tiles must still read as one role: hence no scene edges or framing that make a row of copies look like a
  panorama.
- **The card back** (`back.webp`) stays in the site's own forest green and parchment with a repeating ornament, and no
  role may use those colours as a field. This is the one image that should look like the site's theme, so that a
  face-down card never looks like a role. (The current back averages `#6a5e4b`, within ΔE00 10 of the Dun Centaur and
  Oxpecker fields; it should be redone under this rule with the set.)

### 3.5 Spot inks

Two spot inks are shared by the whole deck and are the only colours outside a role's own three: **lamp gold**
`#f2c14e` (light, fire, eyes, seals) and **moon ivory** `#f7efdc` (moon, paper, cards, steel, teeth). An avatar may
put ONE of them on its key prop: the Sage's lantern, the Eavesdropper's keyhole, the Werewolf's eyes, the Moonsage's
crescent. It gives the "bit more colour" without letting colours multiply, and because the same two inks recur across
the deck they tie the gallery together like a second plate in a print run. If the preferred ink is within ΔE00 20 of
the field (gold on the amber Kindler), the other one is used (`spot()` in `palette.py`).

### 3.6 Both themes

Fields are opaque and full-bleed, so the image itself does not change between themes. Theme fit comes from the frame
the UI draws (section 5), not from the art. Measured: every field is ≥ 11 from parchment and ≥ 14 from the night card
colour, the lightest field (Heir) and the darkest (Hollow Sage) are the ones to eyeball on each theme. See
[`sheets/5-round-parchment.webp`](avatar-pilot/sheets/5-round-parchment.webp) and
[`sheets/6-round-night.webp`](avatar-pilot/sheets/6-round-night.webp).

### 3.7 Colour-blind safety

With 50 roles, colour alone cannot separate every pair for a deuteranope or protanope (they see essentially two colour
dimensions; `palette.py` lists about 30 pairs under ΔE 6 when simulated). The rule is therefore: **any pair that is
weak by colour under simulation must be strong by silhouette.** Concretely (`check.py --palette`): for every pair whose
deuteranope glance distance is under 20, the silhouettes' overlap at 32 px must leave a distance (1 − IoU) of at least
0.5. Twins are covered by value inversion. Siblings must not share a pose.

## 4. Composition

- **One subject.** One character (or creature, or object for formless roles such as the Fogbank) in one pose. No
  scenery, no ground plane, no sky, no moon unless it is the role's prop. A detached prop group (the Tracker's paw
  prints, the Centaur's card) is allowed, at most two.
- **The pose carries the verb.** Choose the pose by what the role DOES at night or by day, not by what it is: look,
  swap, steal, whisper, count, proclaim, bite, burn. The prop is the object of the verb (lantern for reading, trap for
  the Poacher's forced swap, tally stick for counting).
- **Profile or dead front.** Silhouettes read best in pure profile or perfect front view; avoid three-quarter views
  except where the prop needs it.
- **Siblings never share a pose.** Every wolf on the Werewolf team has a different stance: frontal bust (Werewolf),
  diagonal lunge (Biter), low horizontal (Tracker), head at a door (Eavesdropper), upright tiptoe (Moon-Thief).
- **Fill.** The figure covers 12 to 55% of the tile (pilot: 14 to 50%; long horizontal subjects such as the Tracker sit at the low end).
- **Safe areas.** The tile is shown square, as a circle (most chips crop round AND zoom by 1.15 to 1.18), and as 4:3.
  At least 90% of the figure must lie inside the central circle of radius 0.44 of the side, and at least 90% inside the
  middle 75% of the height (the 4:3 band). (Measured on the finished image, where grain blurs the mask edge, accept
  0.88.) The head and the prop must be inside both. A bust may be cut by the BOTTOM
  edge (it then stays anchored to it); nothing else touches an edge. The compositor fits every figure to these rules
  automatically.
- **No frame, border, text or vignette in the image.** The frame is drawn by the UI, so that it follows the theme and
  is not cropped away in round chips.

## 5. What makes it one gallery

Fixed for every avatar:

1. **Full-bleed flat field** in the role's colour.
2. **Tone-on-tone figure** in the field's ink (twins: in its light tint).
3. **Carved light lines**, the same hand: thick, confident, linocut-like strokes, none thinner than about 1/100 of the
   side (5 px at 512).
4. **One shared paper grain** (seed 11 in `compose.py`): a subtle multiply texture identical on every tile, so the set
   looks printed on the same stock as the site's parchment.
5. **The two spot inks**, nowhere else.
6. **The UI frame** (recommended, section 12): a 1 px `--line-strong` keyline with a 3 px `--card` inner rule around the
   square, a name banner set in Fraunces on the role's ink colour, and a team pip from the existing `.team-pip`. The
   team mark lives in the UI, not in the art: a round chip would crop it, and the UI can choose when to show it.

## 6. Complexity budget (testable limits)

All measured by [`check.py`](avatar-pilot/tools/check.py) on the finished 512 px image.

| Limit | Value | Pilot B+ | Current art |
|---|---|---|---|
| Distinct colours (merged within ΔE 12, ≥ 2% of area) | ≤ 4 | 2 to 4 | 7 to 9 |
| Edge density at 128 px (share of pixels on a strong lightness edge) | ≤ 0.25 | 0.10 to 0.24 | 0.29 to 0.55 |
| Subjects | 1 (+ ≤ 2 detached prop groups) | 1 | 2 to 5 + scenery |
| Carved detail strokes | ≤ 15 | about 10 | hundreds |
| Smallest identity feature (ear, prop, horn) | ≥ 1/16 of the side (≥ 2 px at 32 px) | yes | no |
| Figure share of the tile | 12 to 55% | 14 to 50% | n/a (no field) |
| Figure inside the safe circle / the 4:3 band (measured) | ≥ 88% / ≥ 88% | 89 to 100% / 91 to 100% | 61% / 75% (a full scene) |
| Figure against field, median abs(ΔL*) | ≥ 25 | 29 to 52 | n/a |
| Field matches the palette | ΔE ≤ 3 | ≤ 1.7 | n/a |

## 7. Per-role specification

Every current role in `shared/roles.ts`. Field and ink hex values and the nearest colours are generated from
`palette.py` by `python3 tools/specs.py` (palette.py wins if they ever disagree). The specs themselves live in
[`specs.py`](avatar-pilot/tools/specs.py): add a row there for a new role.

| Role | Team | Field (ink) | Subject and pose | Key prop (spot ink) | Nearest colours (ΔE00) | Told apart by |
|---|---|---|---|---|---|---|
| **Werewolf** | werewolf | signal red `#c2453e` (`#4e0000`) | wolf-man bust, dead front, symmetrical, ears up, fangs bared | eyes (gold) | Moon-Thief 14, Biter 14 | the only frontal, symmetrical bust in the deck |
| **Biter** | werewolf | hot coral red `#e75b71` (`#66001a`) | wolf in profile mid-lunge, a rising diagonal, jaws gaping | teeth (ivory) | Werewolf 14, Eavesdropper 14 | diagonal leap vs the Werewolf's frontal bust; lighter, pinker field |
| **Tracker** | werewolf | rust `#ae5217` (`#460000`) | lean wolf in profile, nose to the ground, long and horizontal | trail of paw prints (ivory) | Poacher 14, Ember-Carrier 14 | the only low horizontal wolf; Biter rises, Werewolf faces you |
| **Eavesdropper** | werewolf | rose `#ff94ad` (`#833349`) | wolf-man head in profile pressed to a tall door, one huge ear | keyhole (gold) | Counterfeiter 14, Biter 14 | the door's vertical bar at one edge; pale rose field |
| **Moon-Thief** | werewolf | raspberry `#944f5a` (`#3a0715`) | wolf on its hind legs tiptoeing away, a full moon disc tucked under one arm | the moon (ivory) | Werewolf 14, Poacher 14 | the round disc; upright wolf (Tracker is low, Biter airborne) |
| **Glamour** | werewolf | magenta `#b73681` (`#4d002c`) | wolf-woman bust in three-quarter view holding up an oval hand mirror that shows a smiling human face | mirror glass (ivory) | Forger 14, Moon-Thief 14 | mirror held to its OWN face (Mirage holds a mask out at something else) |
| **Mirage** | werewolf | pale pink `#fccfe6` (`#896779`) | wolf-man at full length holding a theatre mask out at arm's length over a standing card | the mask (ivory) | Will-o'-Wisp 14, Eavesdropper 15 | arm and mask reach AWAY from the body; lightest wolf field |
| **Stalking Horse** | werewolf | dusty terracotta `#af8079` (`#43231f`) | a flat cut-out horse screen on two legs, a wolf's bushy tail showing beneath it | the screen's painted eye (ivory) | Ember-Carrier 14, Biter 15 | a horse shape that is not a centaur: no human torso, flat board edge |
| **Whisperer** | werewolf | plum `#836984` (`#271528`) | hooded human in profile leaning in, a hand cupped at the mouth | none (light tone only) | Hush 14, Moon-Thief 15 | human, cupped hand at the MOUTH (the Eavesdropper's is at the ear, and it is a wolf) |
| **Forger** | werewolf | orchid `#b260bb` (`#42004c`) | seated scribe in profile, an oversized quill raised mid-stroke over a scroll | quill nib and ink line (gold) | Counterfeiter 14, Glamour 14 | the long diagonal quill |
| **Counterfeiter** | werewolf | soft orchid `#d58dca` (`#632d5c`) | crouching figure in a domino mask holding up a big round wax seal | the seal (gold) | Forger 14, Eavesdropper 14 | the mask; the Signet shows a ringed hand, not a person |
| **Spooker** | werewolf | coral `#ff9b87` (`#823a2e`) | a figure under a billowing sheet, arms flung wide, sheet flaring like a ghost | eye holes (ivory) | Ember-Carrier 14, Eavesdropper 14 | the bell-shaped sheet; no visible limbs |
| **Will-o'-Wisp** | werewolf | lavender `#d6bdff` (`#695789`) | a teardrop of cold flame with a trailing tail and two eyes, hovering | the flame core (ivory) | Sentry 14, Mirage 14 | no body at all: a single light shape; the Kindler's flame is held by a person |
| **Mistweaver** | werewolf | lilac `#9780e7` (`#2d246e`) | hooded woman twirling a drop spindle, one long ribbon of mist spiralling from it | the spindle whorl (ivory) | Sentry 14, Forger 14 | the spiral ribbon |
| **Fogbank** | werewolf | grey mauve `#a596a9` (`#403543`) | a low, wide cloud bank filling the lower half, two eyes peering out of it | the eyes (gold) | Farrier 14, Counterfeiter 15 | a horizontal cloud mass; the only formless subject besides the Wisp |
| **Poacher** | werewolf | hunter's brown `#825a48` (`#2f1402`) | crouching man in a slouch hat and long coat, game sack on his back, raising an open jaw trap | the trap's teeth (ivory) | Oxpecker 14, Moon-Thief 14 | the trap; human (the Tracker is a wolf); hat brim (the Cutpurse is bare-headed) |
| **Hush** | werewolf | violet `#685da3` (`#151546`) | hooded figure, finger to its lips, holding open shears in the other hand | the shears (ivory) | Whisperer 14, Pale Herald 15 | finger to lips plus shears; no light carried |
| **Moonsage** (twin) | werewolf | moonlit navy `#002f76` (`#001446`) | the Sage's exact pose, in negative | a crescent moon on the lantern's chain (ivory) | Pale Herald 15, Grey Herder 16 | negative print; crescent instead of lantern |
| **Hollow Sage** (twin) | werewolf | hollow near-black `#2a2330` (`#17111b`) | the Sage's exact pose, in negative; wolf ears push up the hood | an unlit, empty lantern frame (no spot ink) | Pale Herald 14, Grey Herder 16 | the darkest field; ears in the hood; the lantern does not shine |
| **Dun Centaur** (twin) | werewolf | dun brown `#554527` (`#322710`) | the Centaur's exact pose, in negative; the horse tail is a bushy wolf tail | the card (ivory) | Poacher 16, Heavy Hand 17 | negative print on dun; wolf tail |
| **Pale Herald** (twin) | werewolf | dusk violet `#4f3a64` (`#2d1e3c`) | the Herald's exact pose, in negative; the banner on the trumpet hangs torn | trumpet bell (ivory) | Dusk Rustler 14, Hollow Sage 14 | negative print; ragged banner |
| **Dusk Rustler** (twin) | werewolf | dusk plum `#651d43` (`#3a0423`) | the Rustler's exact pose, in negative; a wolf tail under the coat | the lasso loop (ivory) | Pale Herald 14, Moon-Thief 17 | negative print; wolf tail |
| **Stray Herder** (twin) | werewolf | dark teal `#004b51` (`#002a2f`) | the Herder's exact pose, in negative; the one sheep is walking off out of frame | the tally stick (ivory) | Grey Herder 14, Drover 19 | negative print; sheep turned away |
| **Grey Herder** (twin) | werewolf | grey `#414a51` (`#242b30`) | the Herder's exact pose, in negative; a wolf-head pelt worn as a hood | the tally stick (ivory) | Stray Herder 14, Hollow Sage 16 | negative print on grey; pelt hood (it wakes with the pack) |
| **Centaur** | centaur | leaf green `#50973f` (`#003200`) | centaur in profile, torso bowed, reaching down to a single card on the ground | the card (ivory) | Cutpurse 14, Rustler 14 | bowed torso and the card (Chiron rears up with a bow) |
| **Sage** | centaur | cobalt `#0d64bb` (`#001d59`) | hooded elder in profile leaning forward, a lantern held out at arm's length, a staff behind | the lantern (gold) | Notary 14, Hush 15 | the lantern held out; Moonsage is the same figure in negative |
| **Herald** | centaur | sky blue `#36b2fa` (`#004c80`) | figure in profile blowing a long straight trumpet raised at 45 degrees, a banner hanging from it | trumpet bell (gold) | Drifter 14, Sentry 16 | the long diagonal trumpet |
| **Notary** | centaur | periwinkle blue `#5786d9` (`#002962`) | figure in a tall hat with a monocle, holding two cards fanned up to the eye | the two cards (ivory) | Sage 14, Sentry 14 | TWO cards held high (the Centaur's single card lies on the ground) |
| **Herder** | centaur | teal `#2a9a96` (`#003533`) | shepherd with a crook, one sheep at their feet, notching a tally stick | the tally stick (ivory) | Latecomer 14, Cutpurse 14 | crook plus sheep |
| **Rustler** | centaur | chartreuse `#96be5e` (`#345506`) | figure on foot swinging a lasso loop overhead | the loop (ivory) | Pickpocket 14, Centaur 14 | the big loop above the head |
| **Farrier** | centaur | steel `#818a95` (`#242b32`) | smith with a hammer raised over an anvil, a horseshoe on the anvil | the horseshoe (gold) | Fogbank 14, Oxpecker 14 | anvil block plus raised hammer |
| **Cutpurse** | centaur | jade `#1b8561` (`#00250b`) | bare-headed figure on tiptoe slicing the string of a dangling purse with a small knife | the knife blade (ivory) | Centaur 14, Herder 14 | dangling purse; bare head (the Poacher wears a hat) |
| **Pickpocket** | centaur | mint `#6dc896` (`#065c38`) | figure on tiptoe dipping a long hand into the pocket of a coat hung on a peg | none (light tone only) | Latecomer 14, Rustler 14 | the empty hanging coat |
| **Drifter** | centaur | aqua `#78c4d7` (`#125a69`) | wanderer walking, a bundle on a stick over one shoulder | none (light tone only) | Herald 14, Echo 14 | bundle on a stick; mid-stride |
| **Latecomer** | centaur | sage-grey green `#7b9d84` (`#203928`) | figure in a nightcap hurrying, shielding a guttering candle | the candle flame (gold) | Pickpocket 14, Herder 14 | the nightcap's drooping point |
| **Sentry** | centaur | periwinkle `#98adf3` (`#33497c`) | guard standing square with a tall spear and a round shield, head turned to look sideways | shield boss (ivory) | Notary 14, Will-o'-Wisp 14 | vertical spear plus round shield |
| **Chiron** | centaur | petrol blue `#1882a6` (`#00233c`) | bearded centaur rearing up on its hind legs, drawing a bow at the sky | the arrowhead (ivory) | Notary 14, Sage 15 | rearing and upward bow (the Centaur bows down) |
| **Signet** | centaur | pale ice blue `#c4d4e4` (`#5e6a76`) | a raised hand wearing a large signet ring, a sealed letter behind it | the seal (gold) | Sentry 14, Will-o'-Wisp 15 | a hand, not a person; the Counterfeiter wears a mask |
| **Gleaner** | centaur | wheat lime `#cffba3` (`#688b47`) | figure stooping to gather wheat stalks, a basket on the hip | the wheat ears (gold) | Rustler 15, Lure 16 | the basket and wheat sheaf |
| **Echo** | centaur | sea glass `#b3dcd0` (`#517067`) | two identical figures facing each other, one solid and one in outline only | none (light tone only) | Drifter 14, Pickpocket 15 | the doubled, mirrored figure |
| **Drover** (twin) | centaur | deep green `#2f5c36` (`#173a1e`) | the Spooker's exact pose, in negative; the sheet is a drover's cloak and a goad is raised | the goad tip (ivory) | Cutpurse 15, Stray Herder 19 | negative print; the Centaur-team twin of a wolf-team card |
| **Phoenix** | pyre | flame orange `#ea8a2e` (`#6c2c00`) | phoenix rising, wings up in a V, a tail of flame tongues | the eye (ivory) | Ember-Carrier 14, False Witness 15 | the only symmetrical V of wings |
| **Kindler** | pyre | amber `#deb24e` (`#694e00`) | hooded figure kneeling in profile, blowing on a flame cupped in both hands | the flame (ivory on amber) | Lure 14, False Witness 14 | kneeling, flame held close to the face |
| **Lure** | pyre | yellow `#fee97c` (`#8a7d26`) | figure holding a long rod, a small glowing lantern dangling from its line like bait | the dangling light (gold or ivory by contrast) | Kindler 14, Heir 15 | the long rod and hanging bait |
| **False Witness** | pyre | bronze `#b1831c` (`#432600`) | figure with right palm raised taking an oath, the other hand behind its back with crossed fingers | the crossed fingers (ivory) | Heavy Hand 14, Kindler 14 | the raised open palm |
| **Ember-Carrier** | pyre | ember red-orange `#db6e48` (`#5e0f00`) | figure running, an ember pot swinging from a chain | the ember (gold) | Spooker 14, Werewolf 14 | running stride plus swinging pot |
| **Heavy Hand** | pyre | umber `#89744d` (`#271a00`) | burly figure bringing an oversized fist down on a table | none (light tone only) | Oxpecker 14, False Witness 14 | the huge fist |
| **Heir** | pyre | pale gold `#fed7ab` (`#8a6e4c`) | child holding up one large phoenix feather | the feather (ivory) | Kindler 14, Lure 15 | small figure, single big feather |
| **Cuckoo** | loner | olive `#91913e` (`#2e3000`) | cuckoo perched on the rim of a nest, one large egg inside | the egg (ivory) | False Witness 15, Heavy Hand 15 | bird plus nest (the Oxpecker sits on an ox) |
| **Oxpecker** | loner | cocoa `#766e6a` (`#201a18`) | small bird perched on the horn of a big ox head in profile | the bird's eye (ivory) | Poacher 14, Heavy Hand 14 | the ox head's horns |

## 8. Making an avatar (the pipeline)

The pipeline separates the two things a generator is bad at controlling (exact colour, consistent framing) from the
one thing it is good at (drawing a figure). The generator draws in **greyscale tones only**; `compose.py` maps the
tones to the role's exact palette, fits the figure into the safe areas and adds the shared grain. Consequences: colour
distances are guaranteed by construction, the palette can be retuned later without regenerating anything, and twins
can be printed in negative from the same source.

1. **Silhouette** (one image call): generate the role's black silhouette on white with prompt template 8.1. Look at it:
   is the pose the verb, is it one subject, are there frames or ground lines? Regenerate if not.
2. **Carved detail** (one image call): transform THAT silhouette image with template 8.2. Keeping the same source keeps
   the silhouette identical.
3. **Compose** (free, instant): `python3 tools/compose.py B <role> source/B_<role>.png out/<role> --spot`.
4. **Check**: `python3 tools/check.py 'out/{id}.webp' <the role and its colour and pose neighbours> --palette` and the
   contact sheets (`tools/sheet.py`, see `tools/build.sh` for the standard set).
5. For a **twin**: run step 2 of template 8.3 on the ORIGINAL's silhouette to swap the emblem, then steps 2 to 4; the
   compositor prints it in negative because the role is in `TWINS`.

Keep the greyscale sources in the repo (they are small): they are the real asset.

### 8.1 Silhouette prompt

```
A single bold flat solid black silhouette on a pure white background, square format. Subject: {SUBJECT AND POSE,
from the table: who, facing which way, doing what, with what}. The silhouette is pure solid black with only {1 to 3
SMALL CUT-OUTS: an eye, the prop's light, a keyhole} as negative-space cut-outs in white. Centred, filling about 70
percent of the canvas, generous white margin on every side, nothing touching the edges. Style: hand-cut paper
silhouette with slightly irregular carved edges, like a linocut. No gradients, no grey, no outlines, no ground, no
background scenery, no moon, no text, no frame, no border.
```

(For a bust, replace the margin sentence with "the bust cut off by the bottom edge".)

### 8.2 Carved-detail prompt (transform of the silhouette)

```
Turn this black paper-cut silhouette into a bold linocut print. Keep the outline, pose, size and position of the figure
exactly the same. Make the background a flat, perfectly even mid-grey (50 percent grey). Inside the black figure, carve
a modest amount of bold white detail: about {10 to 15} thick strokes for {WHERE: fur tufts on the ruff, robe folds,
the rim of the hood}, plus {FACE FEATURES}. Paint {THE KEY PROP} in flat light grey (75 percent grey), not white.
No stroke thinner than a thick marker line. Only four tones in the whole image: solid black, pure white, flat light
grey for the prop, flat mid-grey background. No texture, no shading, no scenery, no frame, no text.
```

The light-grey prop tone is a lesson from the pilot (section 11, item 10): with three tones the compositor has to
guess which white areas are the prop. With a fourth tone the spot ink lands exactly. `compose.py` currently guesses
(morphological opening of the white areas); update it to read the fourth tone when the full set is made.

### 8.3 Twin emblem prompt (transform of the original's silhouette)

```
Keep this silhouette exactly the same: same figure, same pose, same position and size. Change only {THE ORIGINAL'S
PROP OR FEATURE}: replace it with {THE TWIN'S EMBLEM} of about the same size, drawn as solid black with white inside
where it gives light. Pure black on pure white, no grey, no other changes.
```

### 8.4 Negative guidance (put these in every prompt or check for them)

- No scenery, ground line, horizon, forest, moon or stars unless the moon is the prop.
- No frame, border, vignette, margin panel or text (generators add frames unasked: the pilot's Kindler came back framed).
- No second character, no crowd, no victim lying on the ground.
- No colour in steps 1 and 2: colour comes from the palette, never from the generator.
- Not three-quarter views or foreshortening that turn the silhouette into a blob.
- Nothing thin that carries identity (a horn, a staff, legs) unless it is thick enough at 32 px; the pilot Centaur's
  thin legs are the weakest silhouette in the set.
- Entirely our own imagery: do not reference, imitate or describe the art of any published game, app or artist. Take
  only the principles here.

## 9. Acceptance checklist

A new or regenerated avatar is accepted when all of these pass. Run them on the role together with its 3 nearest
colours and any sibling or twin.

1. **Palette**: `tools/palette.py` passes with the role's field (pairwise ΔE00 ≥ 12, backgrounds ≥ 10, C* ≤ 60, the L*
   rule for originals and twins).
2. **Budget**: `tools/check.py ... --palette` shows colours ≤ 4, detail ≤ 0.25, contrast ≥ 25, in_circle ≥ 0.88,
   in_4x3 ≥ 0.88, figure_share 0.12 to 0.55, field_dE ≤ 3.
3. **Glance distance** (the colour gist: thumbnails averaged to 8x8, round-cropped, compared cell by cell): every
   nearest-neighbour distance ≥ 18. (Pilot: 21.6 at worst; current art: 11.1.)
4. **Colour-blind**: every pair under 20 in the deuteranope gist has silhouette distance ≥ 0.5 (check.py prints them).
5. **Greyscale contact sheet at 32 px** (`sheet.py --grey`): name each tile without colour. Twins must be visibly the
   negative of their original.
6. **Blur test** (`sheet.py --blur`): at 64 and 32 px blurred, the figure is still a recognisable shape, not a smudge.
7. **Round crop on both themes** (`sheet.py --round` and `--round --night` at 26 px): head and prop visible, no tile
   vanishes into the night background.
8. **Nearest-neighbour look**: put the role beside its 3 nearest colours and any role with a similar verb on one sheet at
   150, 64 and 32 px, and confirm by eye that you would not confuse them.
9. **Gallery**: drop it into the full roles gallery mock; it must not be the only tile that looks "different" (detail
   level, line weight, fill).

## 10. The pilot

Ten roles chosen as the hardest cases: four Werewolf-team look-alikes the owner named (Tracker, Biter, Eavesdropper,
Poacher) plus the Werewolf itself; a Centaur role and its shadow twin (Sage, Moonsage); the Pyre pair (Phoenix,
Kindler); and the most duplicated card (Centaur, three copies in the recommended deck). Four styles, all from the same
silhouette per role:

- **A, flat**: field + tone-on-tone silhouette + the light tone in the cut-outs. The netgames level of simplicity.
- **B, linocut**: A plus about ten carved light lines and a face.
- **B+, linocut with spot ink**: B with one shared spot ink on the key prop. (Recommended.)
- **C, colour**: the silhouette repainted by the generator as a five-colour gouache character with outlines, the
  background replaced by the exact field colour. The "moderate colour, like the published game" end of the range.

Made with the session's image generation tool: 34 calls on its default model until the daily quota ran out, and the
last C transform (Kindler) on a second, faster model of the same tool, with comparable results for a transform: 35
image calls in all, including 4 text-to-image calibration images for B and C that were then replaced by transforms.
Generation in greyscale plus programmatic colour, rather than SVG: the generator draws far better figures than
hand-written SVG, and the compositor gives SVG-like control of colour and framing.

| Contact sheet | What it shows |
|---|---|
| [1-colour](avatar-pilot/sheets/1-colour.webp) | current art and A, B, B+, C at 150, 64, 32 px |
| [2-greyscale](avatar-pilot/sheets/2-greyscale.webp) | the same at 64 and 32 px without colour |
| [3-blur](avatar-pilot/sheets/3-blur.webp) | blurred, the glance test |
| [4-deuteranope](avatar-pilot/sheets/4-deuteranope.webp) | simulated deuteranopia |
| [5-round-parchment](avatar-pilot/sheets/5-round-parchment.webp), [6-round-night](avatar-pilot/sheets/6-round-night.webp) | round chips at 64 and 26 px on both themes |
| [7-gallery-mock](avatar-pilot/sheets/7-gallery-mock.webp) | B+ in the recommended gallery tile and in round chips, both themes |
| [palette](avatar-pilot/palette.png) | all 50 field colours with ink, light and a deuteranope strip |
| [checks.txt](avatar-pilot/sheets/checks.txt) | the measurements below, per role |

Results (pilot roles; `checks.txt` has the per-role numbers):

| | Current | A | B | B+ | C |
|---|---|---|---|---|---|
| Glance distance, colour (nearest neighbour: min / mean) | 11.1 / 15.1 | 21.9 / 28.6 | 21.5 / 27.9 | 21.6 / 28.2 | 24.7 / 30.3 |
| Glance distance, deuteranope (min / mean) | 10.1 / 13.6 | 13.2 / 18.9 | 12.0 / 17.6 | 12.1 / 18.0 | 16.3 / 21.5 |
| Weak-colour pairs failing the silhouette test | n/a | 0 | 0 | 0 | 0 |
| Edge density (mean) | 0.37 | 0.12 | 0.17 | 0.17 | 0.10 |
| Distinct colours (mean) | 7.8 | 2.6 | 3.1 | 2.9 | 3.9 |
| Figure contrast below 25 | n/a | none | none | none | Tracker 15, Poacher 17, Sage 21 |

![gallery mock](avatar-pilot/sheets/7-gallery-mock.webp)

## 11. What failed in the pilot, and why (keep these lessons)

1. **The current art fails the glance test**, as the owner said: nearest-neighbour glance distance 11 to 15 (every
   proposed style: 21 to 30). Its detail is so dense (edge density 0.37) that two pictures differ everywhere and still
   read as the same mush. A per-pixel comparison even rated it "distinct": that metric rewards noise, so the checklist
   compares 8x8 gists instead.
2. **The first, hand-picked palette** had eight pairs under ΔE00 10 (Glamour/Forger 5.9, Moonsage/Pale Herald 6.1,
   Sage/Notary 6.7, Cutpurse/Latecomer 6.7). Fifty colours cannot be placed by eye; hence anchors plus a constrained
   search (`spread.py`).
3. **The unconstrained search went neon** (chroma up to 75: a candy-shop gallery that fought the parchment). Capped
   at C* 60.
4. **Tracker against Phoenix**: the closest pair in every style's glance test, because the search pushed the Tracker's
   rust toward the Pyre's orange. Re-anchored to a redder rust (gist distance 17 → 22). It remains the closest pair;
   it is accepted because their silhouettes are far apart (0.73).
5. **Generators add frames.** The Kindler silhouette came back inside a drawn square border despite "no frame". The
   compositor strips frame-shaped components, and transform prompts say "remove the border".
6. **Fresh draws break twins.** The first Moonsage, drawn from text, faced the other way with a different stance.
   Transforming the Sage's own image gave an identical silhouette with only the emblem changed: twins must be made that
   way.
7. **Colour prompts are not colour control.** Asking for "a flat cobalt background" returned a cream margin around a
   blue panel. So C was redone as a transform of the silhouette on flat grey with the background replaced in code.
8. **C fails the contrast rule where the generator paints figures in mid tones**: Tracker's grey wolf on rust (ΔL* 15),
   Poacher's olive coat on brown (17), Sage's navy robe on cobalt (21). Lovely at 150 px, muddy at 32 px and nearly
   invisible in greyscale (sheet 2). Fixable by prompting the figure in darker shades of the field hue, but then C
   converges on B+.
9. **Gold on gold.** The first spot-ink pass put a gold flame on the amber Kindler and a gold eye on the orange
   Phoenix: invisible. Hence the ΔE00 20 fallback to the other ink.
10. **The spot-ink guess is imprecise.** With only black, white and grey to work from, the compositor finds the prop
    by keeping large white blobs, and it also caught the Sage's carved face and the Eavesdropper's inner ear (both
    gold in B+). Fix for production: the prompt paints the prop in a fourth tone (template 8.2).
11. **Compositor bugs found by looking**: the background mask was eroded from the image border (every C figure was
    fitted as if it filled the tile), and a bust cut by the source's bottom edge floated above a stripe of field.
    Both fixed.
12. **Thin limbs**: the Centaur's legs are about 2% of the side and the weakest feature at 26 px. The full set should
    ask for sturdier legs (as the B transform did) or a tighter crop.

## 12. Recommendation

**Roll out B+ (linocut with one spot ink) to all roles.**

- It passes every test with margin: glance distance about 1.9 times the current art's, no colour-blind pair without a
  strong silhouette, 3 colours, edge density less than half the current art's.
- It is the "in between" the owner allowed, leaning to the simple end: flat colour and one bold silhouette carry
  identification exactly as on the netgames cards, while the carved lines, the shared paper grain and the gold or ivory
  spot ink give it a printed, crafted look that belongs to the almanac (a linocut is the natural successor of the
  current woodcut, without its density).
- Colour is fully controlled: the palette can be retuned, a role added or a twin inverted without regenerating images.
- C is prettier at full size and closer to the published game's richness, but it costs one more generation per role,
  lets the generator choose the figure's colours (drift across 50 roles and failures like item 8), and loses most of
  its extra colour at the sizes the game actually uses. If the owner prefers C, adopt it with the rule "figure in
  darker shades of the field hue, contrast ≥ 25", knowing it moves C toward B+.

**Cost of the full set.** Per original role: one silhouette call and one carved-detail transform; per twin: one
emblem transform of the original plus one carved-detail transform. Allow 30% retries: about 130 image calls for the 50
roles. The pilot's 10 silhouettes can be kept, so about 115 remain (including redoing the pilot's carved-detail step
with the four-tone prompt). On the tool used here the quota ran out after about 34 calls in a day, so either 3 to 4 days of sessions or a paid key; at typical per-image API prices this is in
the order of 15 to 25 US dollars (check current pricing). Composing and checking are free and take seconds. A session
can comfortably do 15 to 20 roles including review; budget three sessions, the last one for the gallery review and the
card back.

**How the UI should present avatars** (a separate, small code change after the art lands):

1. **Draw the frame in CSS, not in the image**: square tiles get a 1 px `--line-strong` keyline and a 3 px `--card`
   inner rule; round chips get a 1 px keyline. The frame then follows the theme.
2. **Name banner in the role's ink colour** below gallery and seat tiles, the name in Fraunces in paper colour, with
   the existing `.team-pip` at its left (see sheet 7). The banner repeats the role colour, so identification survives
   even where the art is small. Export the ink colours from `palette.py` into a generated TS map for this.
3. **Stop greyscaling avatars** for roles that are not in the deck (`.deck-role-art img` uses `grayscale(.7)`,
   `.role-chip img` `grayscale(.6)`): colour is now the primary cue, and greyscale makes every unselected role look
   alike. Use reduced opacity with a dashed keyline instead.
4. **Keep the round-chip zoom** (`scale(1.15 to 1.18)`): the safe circle already accounts for it.
5. **Make the four missing avatars** (Hollow Sage, Mirage, Grey Herder, Drover have no file in `public/art`; the app
   shows a broken image for them today) and **redo the card back** under section 3.4.
6. **Remove orphaned art** for retired roles (augur, elderbark, hybrid, moth, sagittarius, sporeling) when the set is
   replaced.

## 13. Open questions for the owner

1. B+ (recommended), A, B or C? Or B+ with C's figure colouring for the larger gallery view only (two images per
   role, which doubles maintenance)?
2. Is "warm for the Werewolf side, cool for the Centaur side" welcome as a tendency, or should the hue carry only role
   family and say nothing about team?
3. Are negative-printed shadow twins right for the game's feel, or should twins look more like their originals (same
   field colour, only the emblem changed)? The negative was chosen because it is the strongest cue for the holder.
4. Team pips on the name banner: always, or only in the rules gallery?
5. Approve the generation budget (about 115 more image calls, spread over several days on the free quota or on a paid
   key).
