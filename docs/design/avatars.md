# Role cards: design guide

How every role's card looks and how to make one for a new role without having seen the conversation that produced
this system. Everything named here is in the repo:

| What | Where |
|---|---|
| The card component and thumbnails | [`src/cards/RoleArt.tsx`](../../src/cards/RoleArt.tsx), styles in [`src/styles/cards.css`](../../src/styles/cards.css) |
| Team and role colours (typed data) | [`src/cards/palette.ts`](../../src/cards/palette.ts) |
| Colour maths, validator, tests | [`src/cards/colour.ts`](../../src/cards/colour.ts), [`validate.ts`](../../src/cards/validate.ts), [`palette.test.ts`](../../src/cards/palette.test.ts) |
| Silhouettes (one black SVG path per role) | [`src/cards/silhouettes/`](../../src/cards/silhouettes/) |
| Card descriptions | the `card` field of each role in [`shared/roles.ts`](../../shared/roles.ts) |
| Generated source grids and the extractor | [`cards/source/`](cards/source/), [`cards/tools/extract.py`](cards/tools/extract.py) |
| Palette proposal tool | [`cards/tools/propose-palette.ts`](cards/tools/propose-palette.ts) |
| Contact sheet and app screenshots | [`cards/contact-sheet-day.webp`](cards/contact-sheet-day.webp), [`-night`](cards/contact-sheet-night.webp), [`cards/shots/`](cards/shots/); made by [`cards/tools/sheet.mjs`](cards/tools/sheet.mjs) and [`shots.mjs`](cards/tools/shots.mjs) |

![every card at full, compact and thumbnail size](cards/contact-sheet-day.webp)

Which cards the deck builder and gallery offer first (the primary set) and which sit in the extended library, with the
evidence for each: [library.md](library.md).

## 1. The idea

The owner's direction: simple art, explicit key information. A clean title at the top, a succinct description at the
bottom, a letter for the team in the bottom right, and a simple silhouette on a coloured field. Colours belong to
teams: **Centaur purple C, Werewolf red W, Phoenix (code: Pyre) orange P.** Each role's field is a colour from its
team's family, so a deck reads as colour families and siblings are still told apart.

Nothing is baked into an image: the silhouette is the only image asset, colour comes from data, every word is real
text. Changing a colour, a description or the layout never means regenerating art.

## 2. The card

```
┌──────────────────────────┐
│       Role name          │  title band   17% of width · white, bold sans (Alegreya Sans), shrinks for long names
├──────────────────────────┤
│                          │
│      ▄▄██▄               │  art          the role's field colour; the silhouette in a darker tone of it,
│     ███████▄  silhouette │               fitted inside a 7-9% margin, never cropped
│      ▀██▀                │
├──────────────────────────┤
│ Succinct description  (W)│  band         25% of width · white text, at most two lines · team letter chip
└──────────────────────────┘
          5 : 7
```

- **Title band**: a deep tone of the field (OKLCH lightness 0.42), white type at contrast at least 4.5.
- **Description band**: a darker tone (lightness 0.30), white type at contrast at least 7.
- **Team letter**: the team's colour on a light chip (`LETTER_CHIP`, cream) with a ring in the same colour. The chip
  is what keeps it legible on any field and in both site themes; the letter is at least 3:1 on it (purple 7.3,
  red 5.5, orange 3.9, slate 6.6).
- **Silhouette**: same hue as the field, darkened until it reaches contrast 2.15 against it (the validator's floor
  is 2.0). Tone on tone, like a printed card, but strong enough for 20 px.

### Size tiers

| Tier | Shape | Shows | Width | Used in |
|---|---|---|---|---|
| **full** | portrait 5:7 | title, art, description, letter | 150 px and up | roles gallery and its detail pane, home page fan (desktop) |
| **compact** | portrait 5:7 | title, art, letter over the art's corner | 80 to 149 px | your role card in the side panel, home fan on phones |
| **thumb** | square | field, silhouette, letter chip | 28 px and up | deck builder (48), result page and centre cards, table seat cards, lobby fan, night order |
| **mini** | square | field and silhouette only | 16 to 27 px | plan chips (20), journal, chat seals, pins |

The portrait card tiers itself: `cards.css` uses container queries on the card's own width, so the same component is
full in the gallery and compact in the side panel. Below 80 px use a thumbnail, not a card.

Thumbnails are images: `thumbSrc(role)` returns an SVG data URL (field, silhouette, letter), so they drop into every
existing `<img>` and keep that place's size and shape (round chips crop to a circle; the silhouette has room for it).
The letter is hidden by a media query inside the SVG when the image is drawn narrower than 28 px.
`thumbSrc(null)` is the card back. In components the old helper name still works: `art(role)` is `thumbSrc`.

The 3D flipping `Card` (`src/components/bits.tsx`) shows thumbnails, or with `printed` the portrait card and back.

### The card back

The site's forest ink (`#22382c`) with a cream frame and a crescent and star (`silhouettes/_back.svg`). It is a
neutral that belongs to the site, far from every role colour (the validator keeps every field at least 12 apart from
it). The favicon is the same emblem (`public/favicon.svg`).

### Selected and not selected

Never grey a role out: the colour is the cue. In the deck builder a card not in the deck is drawn at full colour but
smaller, flat, on a dashed slot; a card in the deck is full size, lifted, ringed in its team colour and carries its
count. In plan chips the chip's own fill and border carry the state; the thumbnail stays in colour.

## 3. Colours

### Team colours

`TEAM_COLOUR` in `palette.ts`, mirrored as CSS tokens `--team-centaur`, `--team-werewolf`, `--team-pyre`,
`--team-loner` in `src/styles/base.css` (a unit test keeps the day values equal to the TS ones; the night theme has
lighter versions for text on dark). The site's `.team-*` classes (deck group headings, chips, badges, pins) use them,
so the site and the cards agree. Text in a team colour uses `--team-text` (darkened in the day theme for contrast).

| Team | Letter | Colour | Field family (OKLCH) |
|---|---|---|---|
| Centaur | C | purple `#6b2fb3` | hue 282-328 (blue-violet to plum), lightness 0.42-0.74 |
| Werewolf | W | red `#c21f1f` | hue 0-38 (rose to rust), lightness 0.40-0.74 |
| Pyre (the Phoenix's team) | P | orange `#c95a08` | hue 44-82 (orange to gold), lightness 0.60-0.84 |
| Loners | L | slate `#4a5a63` | hue 190-230, low chroma (sea-glass greys) |

### Role colours

Each role has one field colour (`ROLE_COLOURS`), chosen from its team's region so that no two roles in the whole set
are closer than **5.5** (Euclidean distance in OKLab times 100; about 2 is just noticeable). The current set's
nearest pair is 6.0. Within the Werewolf team, Werewolves proper (the `wolf` tag) have the deeper, hotter reds and
their human allies the roses, corals and rusts. Everything else on the card (silhouette, bands) is derived from the
field by `tonesOf()`, so a role has exactly one colour to choose.

- **Shadow twins** take their TRUE team's family (Moonsage is red, the Drover purple): the card shows the team letter
  anyway, and the twin's silhouette echoes its original (a Sage-like figure with wolf ears for the Hollow Sage).
- **Loners** get a neutral family and the letter L (proposed; see the open questions).
- **Duplicates** in a deck are identical cards; the deck builder shows the count.
- **Copiers** (Gleaner, Echo) are ordinary Centaur cards.

### Adding a colour for a new role

1. `npx tsx docs/design/cards/tools/propose-palette.ts <team> 3` proposes three colours in the team's region, each
   as far as possible from every colour already used, and prints its nearest distance.
2. Pick one that suits the role (wolf or ally, light or dark subject), add it to `ROLE_COLOURS`.
3. `npx tsx src/cards/validate.ts` prints problems and the nearest pairs; `npm test` runs the same checks. They fail
   on: a role with no colour, a colour outside its team's region, two colours closer than 5.5, a colour within 12 of
   the card back, silhouette contrast under 2.0, white type under 4.5 (title) or 7 (description), a letter under 3
   on its chip, a role with no silhouette, a description outside 3-8 words or over 44 characters.

If a team runs out of room (more roles than its region holds at 5.5 apart), widen its `TEAM_REGION` a little in
lightness first, never into a neighbouring team's hues.

## 4. Silhouettes

### Rules

- One subject, one pose or prop that shows the role's action (the verb), told by the OUTLINE alone.
- A single flat tone: no internal lines, no eyes or cut-outs (the extractor fills holes and closes thin white gaps;
  a meaningful hole, like a lasso loop or a ring, is kept with a per-role option).
- Readable at 32 px: thick limbs and props, nothing thin carrying the meaning.
- No ground line, scenery, frame or text. Entirely our own: never describe, imitate or trace any published game's
  art, including the netgames cards whose layout this borrows.
- Supplied as one black path in an SVG whose viewBox is the figure's tight box (`src/cards/silhouettes/<id>.svg`);
  the code tints and places it.
- A role without a silhouette still renders: the card and thumbnail show its team letter large, in the silhouette's
  tone, as a deliberate placeholder. Nothing ever shows a broken image.

### Making them (the pipeline)

The image generator draws FOUR silhouettes per call in a 2x2 grid (a daily quota of about 34 calls is the limit, so
never spend calls on colour or text). Then, free and instant:

1. Save the grid as `docs/design/cards/source/gridNN.png` and quantise it (`convert f.png -colorspace Gray -colors 16 f.png`).
2. Add `"gridNN": (rows, cols, [role per cell, row-major, None for unused])` to `GRIDS` in `tools/extract.py` (the
   generator sometimes returns 2x3; set the layout to what came back).
3. `python3 docs/design/cards/tools/extract.py gridNN` (needs `pip install potracer scipy pillow numpy`). For each
   cell: threshold, drop grid divider lines, keep the components centred in that cell, close thin white gaps, fill
   holes under 12% of the figure box (or per-role `OPTS`), crop, trace with potrace into one path. A cleaned bitmap
   for checking lands in `source/png/` (not committed).
4. Look at the result in the contact sheet (`/#card-sheet` on the dev server) at full, compact, 32 and 20 px.

Prompt template (fill the four cells; keep the rest word for word):

```
A 2 by 2 grid of four separate icons on a pure white background, each icon centred in its own quarter of the canvas
with wide white space around it and nothing crossing into another quarter. Each icon is one bold flat solid pure black
silhouette: every shape completely filled solid black, including faces, clothing and props, with no white details
inside any shape, no white lines, no cut-outs, no outlines, no shading, no ground line, no shadow, no text, no labels,
no frame, no dividing lines. Chunky, simple, smooth-edged shapes like a road sign pictogram, with thick limbs and props
so each one stays readable when shrunk to a tiny 32 pixel icon. Top-left: {SUBJECT, FACING, DOING WHAT, WITH WHAT}.
Top-right: {…}. Bottom-left: {…}. Bottom-right: {…}.
```

Lessons: detail the generator draws inside a shape (a face, a mask, an envelope's flap) disappears when filled, so
put the meaning in the outline ("the meaning must come from the outer outline alone"). Signet and Counterfeiter had
to be redrawn for this (grid 14).

### Subjects

| Role | Team | Silhouette |
|---|---|---|
| Werewolf | W | wolf head and shoulders in profile, howling |
| Biter | W | wolf leaping on a rising diagonal, jaws open |
| Tracker | W | low wolf, nose to the ground, paw prints ahead |
| Glamour | W | wolf-woman in profile holding up a hand mirror |
| Eavesdropper | W | wolf head with a huge ear pressed to a tall door |
| Moon-Thief | W | wolf on hind legs tiptoeing off with the full moon |
| Mirage | W | wolf-man holding a theatre mask out at arm's length |
| Stalking Horse | W | horse-shaped decoy board with a wolf tail behind |
| Whisperer | W | hooded figure, hand cupped at the mouth |
| Forger | W | hand with a big quill over a scroll |
| Spooker | W | sheet ghost, arms flung up |
| Will-o'-Wisp | W | floating teardrop flame with a curling tail |
| Mistweaver | W | hooded woman with a spindle, a ribbon of mist spiralling up |
| Fogbank | W | low wide bank of fog |
| Poacher | W | crouching man in a slouch hat raising a jaw trap |
| Counterfeiter | W | caped figure in a tricorn holding one stamp, pointing at its copy |
| Hush | W | open scissors snipping a rope |
| Moonsage (twin of Sage) | W | hooded elder holding out a staff topped by a crescent moon |
| Hollow Sage (twin of Sage) | W | hooded figure with wolf ears and snout, a dark lantern |
| Dun Centaur (twin of Centaur) | W | centaur with wolf ears and a bushy wolf tail |
| Pale Herald (twin of Herald) | W | wolf-eared figure blowing a trumpet with a torn banner |
| Dusk Rustler (twin of Rustler) | W | wolf-tailed figure sneaking off dragging a lasso |
| Stray Herder (twin of Herder) | W | shepherd walking away, a sheep wandering the other way |
| Grey Herder (twin of Herder) | W | shepherd with a crook wearing a wolf-head pelt |
| Centaur | C | centaur reaching down to a card on the ground |
| Sage | C | hooded elder holding a lantern out, staff behind |
| Herald | C | figure blowing a long trumpet with a banner |
| Notary | C | figure in a top hat holding two cards to the eye |
| Rustler | C | figure swinging a lasso loop overhead |
| Farrier | C | hammer raised over an anvil |
| Cutpurse | C | knife cutting a purse from a belt |
| Pickpocket | C | long hand dipping into a hanging coat |
| Drifter | C | wanderer mid-stride, bundle on a stick |
| Herder | C | shepherd with a crook and a sheep |
| Latecomer | C | figure in a nightcap hurrying with a candle |
| Sentry | C | guard with a tall spear and round shield |
| Chiron | C | centaur rearing, drawing a bow at the sky |
| Signet | C | signet ring and a wax seal |
| Gleaner | C | figure stooping to gather wheat, basket on hip |
| Echo | C | two identical heads facing each other |
| Drover (twin of Spooker) | C | cloaked drover cracking a whip overhead |
| Phoenix | P | phoenix rising, wings in a V, flame tail |
| Kindler | P | kneeling hooded figure blowing on a cupped flame |
| Lure | P | figure with a fishing rod, a lantern dangling as bait |
| False Witness | P | an oath-raised palm beside a hand with crossed fingers |
| Ember-Carrier | P | figure running, swinging a pot of embers on a chain |
| Heavy Hand | P | huge fist slamming down on a small table |
| Heir | P | small child holding up a big feather |
| Cuckoo | L | cuckoo on a nest's rim with one big egg |
| Oxpecker | L | ox head with a small bird on its horn |

All 50 are final (none is a placeholder). The weakest at 20 px, worth a redraw if quota allows: Signet (reads as a
ring and blob), Pickpocket (the coat on its peg), Hush (thin scissors), Fogbank (a thin strip at thumbnail size).

## 5. Descriptions

The `card` field next to each role in `shared/roles.ts`: what the card does, in plain words, 3 to 8 words, at most
two short lines on the card (44 characters at most). The register of a printed card:

- Say the action, not the rule's detail: "Looks at another player's card", "Must swap blind with a player".
- Lead with what makes it different from its siblings: "Werewolf who peeks, may trade" (a twin), "Kindler whose
  vote counts twice".
- Name a consequence when it IS the card: "If eliminated, the Pyre wins", "Knows the pack. Voted out, wolves win."
- No team name unless it disambiguates (the letter shows the team); no second person; a full stop only between two
  short sentences.

The longer `blurb` (tooltips, deck builder) and the full `rules` (detail view) are unchanged.

## 6. Checklist for a new role

1. Role in `shared/roles.ts` with a `card` description (section 5).
2. A colour in `ROLE_COLOURS` from `propose-palette.ts` (section 3).
3. A silhouette: add it to a grid prompt with three other roles (or redraws), extract it (section 4). Until then the
   card shows the team letter as a placeholder.
4. `npm test` (validator, silhouettes present, descriptions), `npm run typecheck`.
5. Look: `npx vite`, open `/#card-sheet` and `/#card-sheet&night`; compare the new card with its colour neighbours
   (`npx tsx src/cards/validate.ts` lists the nearest pairs) and its silhouette at 20 px.
6. Optionally refresh `docs/design/cards/contact-sheet-*.webp` with `node docs/design/cards/tools/sheet.mjs`
   (set `NODE_PATH=$(npm root -g)` to use the pre-installed Playwright) and the app screenshots with `shots.mjs`
   (needs a local backend: `CONVEX_AGENT_MODE=anonymous npx convex dev`).

## 7. Rejected directions

- **Woodcut scenes** (the first `public/art`, removed): detailed, multi-figure, all in the site's green and purple.
  Beautiful at 150 px, indistinguishable at 20 to 60 px.
- **The four pilots** in [`avatar-pilot/`](avatar-pilot/) (flat silhouette, linocut, linocut with spot ink, full
  colour), each with hue by role and no team code: rejected by the owner. The pilot's lessons that still apply: test
  every role at the small sizes the game really uses; keep colour out of the generated art and map it in code; one
  subject and one verb per role.

## 8. Open questions for the owner

1. **Naming.** The code calls the third team the Pyre and the app shows "Pyre" (team filter, badges). Your direction
   says "Phoenix team: orange P". The letter is P either way; should the visible name become "Phoenix team"?
2. **Loners** (Cuckoo, Oxpecker) are on no team. Proposed: a slate sea-glass family and the letter **L**. Alternatives:
   no letter, or a different neutral.
3. **Twins** are coloured by their true team and show that team's letter. A shadow twin that "passes" for a Sage still
   looks like a Werewolf card in the gallery (by design: the card in your hand is honest; only looks at it lie).
4. **Site accents.** The site's team colours (deck headings, chips, badges) now follow the cards: Centaur moved from
   green to purple and Werewolf from purple to red. Keep, or keep the old accents outside the cards?
