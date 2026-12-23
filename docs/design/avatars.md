# Role cards: design guide

How every role's card looks and how to make one for a new role without having seen the conversation that produced
this system. Everything named here is in the repo:

| What | Where |
|---|---|
| The role icon (the only way to show a role small) and its preview | [`src/cards/RoleIcon.tsx`](../../src/cards/RoleIcon.tsx), [`rolePreview.tsx`](../../src/cards/rolePreview.tsx); the full form [`RoleDetail.tsx`](../../src/cards/RoleDetail.tsx); section 9 |
| The drawing primitives (card face, thumbnails; internal to `src/cards`) | [`src/cards/RoleArt.tsx`](../../src/cards/RoleArt.tsx), styles in [`src/styles/cards.css`](../../src/styles/cards.css) |
| Team and role colours (typed data) | [`src/cards/palette.ts`](../../src/cards/palette.ts) |
| Colour maths, validator, tests | [`src/cards/colour.ts`](../../src/cards/colour.ts), [`validate.ts`](../../src/cards/validate.ts), [`palette.test.ts`](../../src/cards/palette.test.ts) |
| Silhouettes (one black SVG path per role) | [`src/cards/silhouettes/`](../../src/cards/silhouettes/) |
| Card descriptions | the `card` field of each role in [`shared/roles.ts`](../../shared/roles.ts) |
| Generated source grids and the extractor | [`cards/source/`](cards/source/), [`cards/tools/extract.py`](cards/tools/extract.py) |
| Gradient tuning tool | [`cards/tools/tune-gradients.ts`](cards/tools/tune-gradients.ts) |
| Contact sheet and app screenshots | [`cards/contact-sheet-day.webp`](cards/contact-sheet-day.webp), [`-night`](cards/contact-sheet-night.webp), [`cards/shots/`](cards/shots/); made by [`cards/tools/sheet.mjs`](cards/tools/sheet.mjs) and [`shots.mjs`](cards/tools/shots.mjs) |

![every card at full, compact and thumbnail size](cards/contact-sheet-day.webp)

Which cards the deck builder and gallery offer first (the primary set) and which sit in the extended library, with the
evidence for each: [library.md](library.md).

## 1. The idea

The owner's direction: simple art, explicit key information. A clean title at the top, a succinct description at the
bottom, a letter for the team in the bottom right, and a simple silhouette on a coloured field. Colours belong to
teams: **Centaur blue C, Werewolf red W, Phoenix (code: Pyre) orange-gold P.** The owner liked the simple cards but
asked for roles to be easier to tell apart by colour, so each role's field is a smooth **two-colour gradient** from its
team's family with its own orientation. The pair of colours plus the direction is the second cue after the
silhouette, and a deck still reads as colour families.

Nothing is baked into an image: the silhouette is the only image asset, colour comes from data, every word is real
text. Changing a colour, a description or the layout never means regenerating art.

## 2. The card

```
┌──────────────────────────┐
│       Role name          │  title band   17% of width · white, bold sans (Alegreya Sans), shrinks for long names
├──────────────────────────┤
│                          │
│      ▄▄██▄               │  art          the role's two-colour gradient; the silhouette in one flat dark tone,
│     ███████▄  silhouette │               fitted inside a 7-9% margin, never cropped
│      ▀██▀                │
├──────────────────────────┤
│ Succinct description  (W)│  band         25% of width · white text, at most two lines · team letter chip
└──────────────────────────┘
          5 : 7
```

- **Art**: a smooth two-stop gradient (`ROLE_ART`: colour A, colour B, orientation), drawn as a CSS gradient
  interpolated in OKLab where the browser supports it, so the middle never goes grey or muddy. There is no texture
  and no third stop.
- **Title band**: a deep tone of colour A (OKLCH lightness 0.40), white type at contrast at least 4.5.
- **Description band**: a deeper tone of colour B (lightness 0.29), white type at contrast at least 7.
- **Team letter**: the team's colour on a light chip (`LETTER_CHIP`, cream) with a ring in the same colour. The chip
  is what keeps it legible on any field and in both site themes; the letter is at least 3:1 on it (blue 6.9,
  red 5.5, orange-gold 4.0, slate 6.6).
- **Silhouette**: one flat tone in the darker stop's hue, darkened until it reads against BOTH ends of the gradient
  (contrast at least 1.9 on each; the tool aims for 1.98). It is tone on tone, like a printed card, but strong enough
  for 20 px.
- **Yellows**: a darkened yellow turns olive, so any darker tone of a yellow (silhouette, bands) takes an amber hue
  instead (`warm()` in `palette.ts`). Pyre cards therefore get ember-brown silhouettes and bands.

### Size tiers

| Tier | Shape | Shows | Width | Used in |
|---|---|---|---|---|
| **full** | portrait 5:7 | title, art, description, letter | 150 px and up | roles gallery and its detail pane, home page fan (desktop) |
| **compact** | portrait 5:7 | title, art, letter over the art's corner | 80 to 149 px | your role card in the side panel, home fan on phones, the result tiles on the table (the final character) |
| **thumb** | square | gradient, silhouette, letter chip | 28 px and up | deck builder (48), result page and centre cards, table seat cards, lobby fan, night order |
| **mini** | square | gradient and silhouette only | 16 to 27 px | plan chips (20), journal, chat seals, pins |

The portrait card tiers itself: `cards.css` uses container queries on the card's own width, so the same component is
full in the gallery and compact in the side panel. Below 80 px use a thumbnail, not a card.

Thumbnails are images: `thumbSrc(role)` returns an SVG data URL (the same gradient as an SVG gradient, silhouette,
letter), so they drop into every
existing `<img>` and keep that place's size and shape (round chips crop to a circle; the silhouette has room for it).
The letter is hidden by a media query inside the SVG when the image is drawn narrower than 28 px. The gradient is
kept at every size: the contact sheet shows it does not make 48, 32 or 20 px thumbnails noisier (a smooth two-stop
field has no detail to alias), and at 20 px the direction is still a visible cue. If it ever did, the fallback is
the gradient's middle colour (`tones.mid`), which the validator already keeps apart between roles.
`thumbSrc(null)` is the card back. `thumbSrc` is internal to `src/cards`: components draw a thumbnail with
`<RoleIcon role={…} />` and a card back with `<CardBack />` (section 9).

The 3D flipping `Card` (`src/components/bits.tsx`) shows a `RoleIcon` on its face (a thumbnail, or with `printed`
the portrait card) and a `CardBack` on its back.

### The card back

The site's forest ink (`#22382c`) with a cream frame and a crescent and star (`silhouettes/_back.svg`). It is a
neutral that belongs to the site, far from every role colour (the validator keeps both stops of every gradient at
least 12 apart from it). The favicon is the same emblem (`public/favicon.svg`).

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

| Team | Letter | Colour | Gradient family (OKLCH; `TEAM_REGION`) |
|---|---|---|---|
| Centaur | C | indigo-blue `#3b44c4` | hue 242-304 (blue through indigo to blue-violet), lightness 0.40-0.88 |
| Werewolf | W | red `#c21f1f` | hue 350-30 (crimson, scarlet, rose, magenta-red, wine), chroma at least 0.12 (never brown, tan or salmon), lightness 0.38-0.78 |
| Pyre (the Phoenix's team) | P | orange-gold `#b86400` | hue 48-100 (orange, gold, yellow), chroma at least 0.12 (never beige), lightness 0.64-0.95 |
| Loners | L | slate `#4a5a63` | hue 185-220, low chroma (sea-glass greys) |

### Role gradients

Each role has a gradient in `ROLE_ART`: `{ a, b, dir }`. The `dir` field is one of:
- `down`: top to bottom;
- `right`: left to right;
- `diag`: top-left to bottom-right;
- `anti`: bottom-left to top-right (rising);
- `radial`: a glow just above the centre, spreading outwards.

Both stops lie in the team's region. Everything else on the card (silhouette, bands, the middle colour) is derived by
`tonesOf()`.

How the gradients were chosen:
- **Design first.** Each pair was picked by hand in OKLCH for its role:
  - the Werewolf is scarlet into crimson, running down;
  - the Sage is a violet glow into deep indigo (its lantern);
  - the Phoenix rises from orange into yellow;
  - the Lure is a yellow glow;
  - the Echo is a mirror: two hues at equal lightness, left to right.
- **Wolves and allies.** Werewolves proper (the `wolf` tag) take the hottest reds; their human allies the roses,
  magenta-reds and wines.
- **Twins echo their originals.** A shadow twin keeps its original's orientation in its own team's family, so the pair
  reads as related:
  - Sage, Moonsage and Hollow Sage are all radial;
  - Herder, Stray Herder and Grey Herder all run down;
  - Centaur and Dun Centaur run down;
  - Rustler and Dusk Rustler run diagonally;
  - Herald and Pale Herald run left to right;
  - Spooker and Drover rise.
  The contact sheet's first row shows every twin group.
- **Then tuned apart.** `tools/tune-gradients.ts` nudged the stops, not the orientations, until no two roles look
  alike. Each stop stays close to its designed colour, and pairs of primary-library roles get the widest separation.

Distance between two roles is the mean OKLab distance (times 100; about 2 is just noticeable) between their gradients
sampled on a 3x3 grid, so the same two colours in a different direction count as different. The validator requires:
- whole gradients at least **8** apart (nearest pair now 8.1; nearest pair of primary-library roles 9.6, Phoenix and Ember-Carrier);
- middle colours at least **4** apart, because the middle colour is what a card reads as from afar or at 20 px
  (nearest now 5.0);
- each gradient's own two stops between 6 and 38 apart: visible, but calm, with nothing that vibrates.

Other rules:
- **Shadow twins** take their TRUE team's family (Moonsage is red, the Drover blue) and echo their original's
  orientation.
- **Loners** get a neutral family and the letter L (proposed; see the open questions).
- **Duplicates** in a deck are identical cards; the deck builder shows the count.
- **Copiers** (Gleaner, Echo) are ordinary Centaur cards.

**Comparison.** The contact sheet's comparison row ([gradient-comparison.webp](cards/gradient-comparison.webp)) shows four cards three ways: a flat colour (the previous version),
a gradient in the art only (chosen), and a gradient through the whole card with translucent bands. The whole-card
version loses the solid title and description bands that frame every card and keep the text legible: white type over
a yellow gradient fails contrast. It also makes neighbouring cards blur together. So the gradient stays in the art.

### Adding a gradient for a new role

1. Choose an orientation that fits the role's action and differs from its nearest siblings. For a twin, use its
   original's orientation.
2. Add `newrole: { a, b, dir }` to `ROLE_ART`, with two colours from the team's region (pick them in OKLCH:
   `lchToHex` in `colour.ts`).
3. `npx tsx docs/design/cards/tools/tune-gradients.ts newrole` nudges only that role's stops clear of the rest and
   prints its line; paste it in.
4. `npx tsx src/cards/validate.ts` prints problems and the nearest pairs (whole gradient and middle colour);
   `npm test` runs the same checks. They fail on:
   - a role with no gradient, or a stop outside its team's region;
   - two gradients closer than 8, or middle colours closer than 4;
   - a gradient's own stops less than 6 or more than 38 apart;
   - a stop within 12 of the card back;
   - silhouette contrast under 1.9 on either stop;
   - white type under 4.5 (title) or 7 (description);
   - a letter under 3:1 on its chip;
   - a role with no silhouette;
   - a description outside 3-8 words or over 44 characters.

If a team runs out of room, widen its `TEAM_REGION` a little in lightness first, never into a neighbouring team's
hues or toward brown.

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
| Den Keeper | W | hooded woman in a long cloak holding up a lantern, a wolf peeking out from behind her (grid 17) |
| Mistweaver | W | hooded woman with a spindle, a ribbon of mist spiralling up |
| Fogbank | W | a tall wall of fog with two curling wisps reaching out like fingers |
| Poacher | W | crouching man in a slouch hat raising a jaw trap |
| Counterfeiter | W | caped figure in a tricorn holding one stamp, pointing at its copy |
| Hush | W | a head in profile, a large hand clamped over its mouth from behind |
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
| Pickpocket | C | a thief in a flat cap tiptoeing behind a walking man, hand in his back pocket |
| Drifter | C | wanderer mid-stride, bundle on a stick |
| Herder | C | shepherd with a crook and a sheep |
| Latecomer | C | figure in a nightcap hurrying with a candle |
| Wrangler | C | wrangler in a wide-brimmed hat between two horse heads, holding each by its halter rope, arms spread (grid 16) |
| Ostler | C | stable hand in a flat cap holding up a big card and pointing (grid 17) |
| Nomad | C | wanderer in a wide hat walking with a staff (grid 17) |
| Stablemate | C | two horses side by side, heads together (grid 17) |
| Stalwart | C | centaur standing square behind a tall kite shield (grid 17) |
| Apprentice Sage | C | young hooded apprentice holding a small lantern up, a book under the arm (grid 18) |
| Bellwether | C | ram with curled horns and a bell at its neck (grid 18) |
| Outrider | C | scout galloping with a pennant on a spear (grid 18) |
| Turncoat | C | cloaked figure striding off, cape swirling, holding a mask aside (grid 18) |
| Whelp | W | wolf cub sitting, howling (grid 18) |
| Stray Outrider (twin of Outrider) | W | mounted scout in a wolf-eared hood with a spear (grid 18) |
| Yokemate | C | two horse heads under one yoke (grids 19-22) |
| Stargazer | C | centaur raising a spyglass to a star (grids 19-22) |
| Dewreader | C | centaur bending to read tracks on the ground (grids 19-22) |
| Brumby | C | wild horse bucking (grids 19-22) |
| Night Mare | C | horse's head with a crescent moon (grids 19-22) |
| Groom | C | a grooming brush (grids 19-22) |
| Torchbearer | C | centaur holding a torch up (grids 19-22) |
| Yearling | C | young horse standing (grids 19-22) |
| Mule | C | mule kicking out behind (grids 19-22) |
| Warder | C | centaur behind a large shield (grids 19-22) |
| Moonstruck | C | wolf-headed horse howling under a full moon (grids 19-22) |
| Sire | W | wolf standing over its cubs (grids 19-22) |
| Keen-Eye | W | wolf holding up a magnifying glass (grids 19-22) |
| Sleeper | W | wolf curled up asleep (grids 19-22) |
| Sentry | C | guard with a tall spear and round shield |
| Chiron | C | centaur rearing, drawing a bow at the sky |
| Signet | C | a sealed envelope with a rosette seal and two ribbon tails |
| Gleaner | C | figure stooping to gather wheat, basket on hip |
| Echo | C | two identical standing figures, one offset behind the other like a double exposure |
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

All 62 are final (none is a placeholder). The five weakest at 20 px (Signet, Fogbank, Echo, Hush, Pickpocket) were
redrawn in grid 15 at the owner's request, with the meaning moved into the outline.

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
2. A gradient in `ROLE_ART`, tuned with `tune-gradients.ts` (section 3).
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
- **One flat colour per role** (the first version of this system): simple and clean, but roles in a team were too
  hard to tell apart by colour, and some Werewolf cards drifted into brown and tan. Replaced by two-colour gradients.
- **The four pilots** in [`avatar-pilot/`](avatar-pilot/) (flat silhouette, linocut, linocut with spot ink, full
  colour), each with hue by role and no team code: rejected by the owner. The pilot's lessons that still apply: test
  every role at the small sizes the game really uses; keep colour out of the generated art and map it in code; one
  subject and one verb per role.

## 8. Decisions taken (owner, via the coordinator)

1. **Naming.** The third team stays "Pyre" everywhere a player sees it; its letter is P.
2. **Loners** (Cuckoo, Oxpecker): the teal sea-glass family with the letter **L**.
3. **Site accents** follow the cards: the site's team colours (deck headings, chips, badges) are the card colours,
   now Centaur blue, Werewolf red, Pyre orange-gold.
4. **Twins** are coloured by their true team and show that team's letter. A twin that "passes" for a Sage still looks
   like a Werewolf card in the gallery, by design: the card in your hand is honest; only looks at it lie.
5. **Weak silhouettes** (Signet, Fogbank, Echo, Hush, Pickpocket) redrawn (section 4).

## 9. Roles in icon form are always rendered with RoleIcon

**The rule.** Anywhere a role is shown smaller than its full form (a thumbnail, a chip, a pin, a log heading, a seat or
centre card, a deck-builder tile, a gallery card, a row of the palette, the compact card in the side panel), it is a
[`RoleIcon`](../../src/cards/RoleIcon.tsx): `<RoleIcon role="sage" />` for the square thumbnail (an `<img>`, sized by
`size` or by the place's CSS), `<RoleIcon role="sage" form="card" />` for the portrait card. A new place that shows a
role uses it too. There is nothing else to use: see "the boundary" below.

**What it always does.** Every RoleIcon opens the role's preview: the full card beside the complete description of
what the card does ([`RoleDetail`](../../src/cards/RoleDetail.tsx): the whole `rules` text, the team, each night
action with its description, its phase and its default place in the night, the steps, and the vote, day and win
powers). The same `RoleDetail` is the detail pane of the roles gallery. This is not a prop and cannot be switched off.

| With | The preview opens | And closes |
|---|---|---|
| a mouse | after 0.4 s over the icon (0.1 s when moving on from another icon), or anywhere on a control whose own content is exactly one icon (a role chip, a gallery card, a palette row) | on leaving, on pressing, on Escape |
| a keyboard | at once when the icon takes focus (an icon outside a control is a tab stop), or such a control does; when the arrow keys select a palette row that has one | on blur, on Escape (that Escape does nothing else: a dialog underneath stays open) |
| touch | pinned, on a long press of any icon (the tap it would have been is swallowed), or on a tap of an icon that is not inside a control | by its close button, a tap elsewhere, Escape |
| a click, Enter or Space on an icon that is not inside a control | pinned (the way to scroll a long rule with a mouse) | the same |

Hovering and focusing never take the pointer (`pointer-events: none`), so an icon that is, or is inside, a button
still acts on a click or a tap. Pinned, the preview is a small `dialog` that scrolls inside. On hover and focus it is a
`tooltip` that the icon (or its control) points at with `aria-describedby`. The icon's accessible name is the role's
name and team. Motion follows `prefers-reduced-motion`.

**No native tooltip beside it.** A role icon's only tooltip is its preview. A browser's own `title` tooltip appears
when the pointer rests on the element that carries it or on anything inside it, so it would pop up over the preview:
RoleIcon takes no `title`, and no element that has a role icon inside it (a seat tile, a pin, a chip, a result
tile, a log heading) may carry one, nor anything inside a control that is a role icon's. What the PLACE means
("Dealt Sage", "Became Rustler", what a pin records, why a seat lost) is said in words beside the icon, or in the
icon's accessible name (`label`), or on a sibling that has no icon in it (the action's name on the night track
carries the action's description). [`src/cards/tooltips.test.ts`](../../src/cards/tooltips.test.ts) reads the JSX
of every component and fails on a `title` in any of those places.

**How it is built** ([`rolePreview.tsx`](../../src/cards/rolePreview.tsx)). A RoleIcon does nothing but mark its
element `data-role-icon="<role id>"`. One set of listeners on the document, installed when the RoleIcon module loads,
finds the icon under the pointer or the focus; one layer at the end of `<body>` (its own React root, `position: fixed`,
`z-index` above every dialog, created the first time it is needed) holds at most one preview. So a table of two hundred
icons mounts no popovers and no listeners, nothing clips the preview, and no provider is needed for it to work. It is
placed beside its icon (narrower if it must be), else below or above, and always inside the screen.

**Hidden information.** The preview is given a role id and nothing else, and `RoleDetail` imports nothing about a
table: it can only show the public definition of the character, never who holds a card or what happened. A face-down
card is a `CardBack`, which is not a role icon and previews nothing; a card that has not turned over yet is inert.
Where a copier is shown beside what it became, each icon previews its own character. A control that merely contains
icons (a seat tile with its pins and a face-down card) previews only under the icon itself.

**The boundary, and how it is kept.** Role art has two public modules: `src/cards/RoleIcon.tsx` (`RoleIcon`,
`CardBack`, `TeamLetter`) and `src/cards/RoleDetail.tsx` (the full form). The drawing primitives (`RoleArt.tsx`:
`thumbSrc`, `CardFace`, `CardBackFace`, the silhouettes), the gradients (`palette.ts`) and the preview layer are
internal to `src/cards`. [`src/cards/boundary.test.ts`](../../src/cards/boundary.test.ts), part of `npm test`, reads
every source file under `src` and fails if:

- a file outside `src/cards` imports anything from `src/cards` but `RoleIcon` or `RoleDetail` (the development
  contact sheet, from `main.tsx`, is the one exception), or names a primitive, a silhouette or `data-role-icon`;
- a file inside `src/cards` other than `RoleIcon.tsx`, `RoleDetail.tsx` and the contact sheet imports `RoleArt.tsx`,
  or anything but `RoleIcon.tsx` imports the preview layer;
- `RoleIcon` stops marking both of its forms, or stops installing the layer;
- `RoleDetail`, `RoleIcon` or the layer import the store, a player's knowledge or the backend.

There is no escape hatch. If a place truly cannot have a preview, it is not showing a role icon: show the full form
(`RoleDetail`) or the back (`CardBack`).
