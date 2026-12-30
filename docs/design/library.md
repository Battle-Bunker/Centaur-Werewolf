# The card library: primary and extended

The game has 84 roles, which is too many to scan when building a deck. Each role has a `library` field in
`shared/roles.ts`:

- **primary**: a lean set of 24 roles: 18 chosen from the balance research, plus six the owner asked for or approved (the Hush, and
  since 23 December the Pale Foal, Cutpurse, Ostler and Wrangler, and since 25 December the Assayer). The deck builder, the roles gallery and the
  palette's add-role page offer these first.
- **extended**: every other role. They are not deleted and they are fully playable. One click ("Show full library
  (N more)") reveals them in place, grouped and marked "extended". A deck that already holds an extended role always
  shows it, and a search in the deck builder looks through every role.

Agents see the same split. The rules reference (`rules_read`, generated into `docs/rules-reference.md`) names each
card's library. `setup.addRole` accepts any role id.

The viewer's choice (primary or full) is remembered per browser in `localStorage` (`cw.fullLibrary`). It is the same
setting in the deck builder, the gallery and the palette, and an unavailable storage simply starts with the primary
set. Code: `src/app/library.ts`. Tests: `shared/library.test.ts`. The tests check:

- the primary set holds 14 to 24 roles;
- every team has a basic kit;
- no twin is offered without its original;
- no Herder is offered without a Stray Herder;
- the research's leading decks for 5 to 8 players use only primary cards.

## One Night Ultimate Werewolf names

Every role of One Night Ultimate Werewolf (as listed on netgames.io) has one character here that does the same thing.
`shared/onu.ts` holds the pairs, with a note where ours departs from the original. The names are tags for search only.
A player can type one in the gallery, the deck builder or the palette's add-role page, and a match is shown even while
the extended library is hidden. Our names, wording and art are our own. "Giant Wolf" is left out: that site does not
offer it.

The Torchbearer shows everyone a card, which a player cannot forge. That departs from the rule that public evidence
must be forgeable; it was accepted to match the Revealer, and what is shown is only what the Torchbearer saw.

## How the primary set was chosen

The evidence is in `docs/research/`: [overnight-summary.md](../research/overnight-summary.md),
`results/players-{5,6,7,8}.md`, [results/confirm.md](../research/results/confirm.md),
[card-calibration.md](../research/card-calibration.md), [change-requests.md](../research/change-requests.md) and
`roster-report.html`.

A role is **primary** if at least one of these holds:

- **(a)** it is in a leading roster or the best scenario of the study;
- **(b)** the research recommends it as a fix or a default;
- **(c)** it is needed so that each team has a coherent basic kit.

A role is **extended** if the research falsified it or found it degenerate as built, never tested it, or tested it
only with results contaminated by a harness bug. The exception is a role that also meets (a), (b) or (c).

Two pairing rules also apply:

- research change 3: a Herder is offered only together with a Stray Herder;
- a shadow twin is pointless without its original.

The leading decks are all primary-only:

| Players | Deck | Source |
|---|---|---|
| 5 | Two-Foal Pale Pyre: werewolf, palefoal, phoenix, lure, sage, rustler, centaur ×2 | the best 5-player roster (23 December, [gbo1](../research/results/gbo1.md)) |
| 6 | PY6: werewolf ×2, phoenix, lure, sage, moonsage, rustler, centaur, pickpocket | the 6-player roster |
| 6 | Assayer Six: PY6 with an Assayer for the Pickpocket | beside PY6 since 25 December ([gbo2](../research/results/gbo2.md)) |
| 7 | Shadow Court K7: werewolf ×2, moonsage, strayherder, sage, herder, rustler, sentry, centaur ×2 | two teams |
| 7 | P7: Pyre plus ember | the best single scenario of the study |
| 8 | Mirror Hall: Hollow Sage, Dun Centaur, Spooker | 8 players is not solved |

The 8-player row is the exception: Mirror Hall uses the Dun Centaur, which stays extended (question 4 below).

## Every role

The table dates from the first split; later cards are not all listed. The primary set now has 24 roles.

| Role | Team | Library | Evidence (one line) |
|---|---|---|---|
| Werewolf | W | **primary** | (c) the baseline wolf; in every leading roster |
| Moonsage | W | **primary** | (a) in PY6, K7 and Q1D; the research's "model card" (calibration F) |
| Hollow Sage | W | **primary** | (b) recommended as the default Sage twin at 7+ seats: the 8-player duel went from 5-0 to 4-1 (H1) |
| Stray Herder | W | **primary** | (a) K7; (pairing) the only thing that makes a Herder contestable (change 3) |
| Spooker | W | **primary** | (a) Q1D, S7 (path 3.8), M1HS; uncheckable direction is a model credibility card |
| Pale Foal | W | **primary** | (a) in all four of the best five-player decks of 23 December (DF5, PF5, CA5, TW5) |
| Mirage | W | **primary** | (a)(b) the 7-player session's own card for M7 "Veils" (frames in 3 of 4 natural games); replaces the Glamour, which always self-dressed |
| Stalking Horse | W | extended | never tested in a counted game (calibration only: "S at 5p") |
| Glamour | W | extended | GL6 rejected (path 1.25) and natural Glamours dress themselves; the Mirage does its job better (F-G7-glamour talk-live, but in a roster now replaced by M7) |
| Moon-Thief | W | extended | its day swap is a rule option, off by default; the after-talk swap was answerable (Centaurs 3-0, prediction falsified) but it is in no leading roster |
| Tracker | W | extended | never tested (one mention) |
| Whisperer | W | extended | only in M7 (4 natural games); not needed for a basic kit |
| Forger | W | extended | needs a Herald; Herald and Forger in no leading roster |
| Eavesdropper | W | extended | coarse only (C6 Mirror: the mirror claim was never made; calibration warns of coin-flip duels) |
| Biter | W | extended | never tested in a counted game; calibration predicts it is too strong at small tables |
| Will-o'-Wisp | W | extended | coarse only (M5 Fog, 2 games); calibration "adds noise" |
| Mistweaver | W | extended | never tested |
| Den Keeper | W | extended | added 9 Dec 2026 at the owner's request (a wolf ally that sees the cards of players who believe they are Werewolves); never tested |
| Fogbank | W | extended | coarse only (M5 Fog); calibration "noise" |
| Poacher | W | extended | not in any roster; calibration "W: helps the Centaurs more than the wolves" |
| Counterfeiter | W | extended | SE6 rejected (parity bloc), M3 coarse; needs a Notary or Signet |
| Hush | W | **primary** | the owner asked for it specifically. Its research results are contaminated by the Hush harness bug (G7, M3; fixed, not yet retested in a full game), and its vote-phase cut is an after-talk power (CR-2): consider the `cutDuringVote` rule off |
| Dun Centaur | W | extended | only in M1H/M1HS (8 players, not solved; one talk-live scenario) |
| Pale Herald | W | extended | never tested; calibration "W: it publishes a truth" |
| Dusk Rustler | W | extended | never tested |
| Grey Herder | W | extended | **falsified**: A1 Centaurs 5-0 ("do not use") |
| Centaur | C | **primary** | (c) the basic Centaur; in every leading roster |
| Sage | C | **primary** | (c) the table's main lead; in every leading roster |
| Rustler | C | **primary** | (a) in every leading roster (Q3, PY6, K7, P7, M1H) |
| Sentry | C | **primary** | (a) Q3, K7, P7, M1H |
| Pickpocket | C | **primary** | (a) PY6, P7, M1H; "the most direct engine of path dependence" |
| Herder | C | **primary** | (a) K7 (with the Stray Herder only, change 3); D6 |
| Drover | C | **primary** | (b) the 5-player session's fix: F1 went from wolves 5-0 to Centaurs 4-1 (adopt as option, change 10); the Spooker's twin |
| Echo | C | **primary** (doubtful) | (a) in M7 "Veils" (7p #2) and M2 "Pyre Eight" (8p #3); the owner asked for the copiers; see question 2 |
| Herald | C | extended | in no leading roster; pairs with a Forger; calibration "S at 5p without a Forger" |
| Notary | C | extended | PF6 swept 5-0 (the Notary knew both cards, path 1.0); change 7 proposes a redesign |
| Farrier | C | extended | only in the default recommended deck; no research roster |
| Cutpurse | C | **primary** | (a) in CD8, CA8 and CA5, balanced decks of 23 December, as One Night's Robber; before that: Q2 Three Hands (5p #2) had talk-dead classes (F4, F7 degenerate, 15 of 20 unanimous); X7 Thieves |
| Drifter | C | extended | coarse only (TW6c, SO6, GL6, all rejected rosters) |
| Latecomer | C | extended | Q2 (talk-dead classes), PY6L swept 5-0 |
| Chiron | C | extended | never tested (in the default recommended deck only) |
| Wrangler | C | **primary** | (a) in TW5, CA8 and CA5, as One Night's Troublemaker; before that: added 9 Dec 2026 at the owner's request (optional blind swap of two other players' cards, a Centaur-team Ember-Carrier swap); never tested |
| Ostler | C | **primary** | (a) in TS6, CA8 and CA5, as One Night's Witch; before that: added 9 Dec 2026 at the owner's request (may see a centre card, then must swap it with any player's card); never tested |
| Nomad | C | extended | added 9 Dec 2026 at the owner's request (blind swap with a chosen centre card; the Drifter without the look); never tested |
| Stablemate | C | extended | added 9 Dec 2026 at the owner's request (blind swap with a neighbour); never tested |
| Stalwart | C | extended | added 9 Dec 2026 at the owner's request (its holder cannot be eliminated; since 23 Dec 2026 the next most voted falls instead, with at least 2 votes); never tested |
| Apprentice Sage | C | extended | added 9 Dec 2026 from docs/research/roster-candidates.md (reads a card right after the Sage only if no Sage was dealt to a player); never tested |
| Bellwether | C | extended | added 9 Dec 2026 from the roster candidates (its holder's vote breaks a tie for the most votes); never tested |
| Outrider | C | extended | added 9 Dec 2026 from the roster candidates (last in the night, counts neighbours on the Werewolf team); never tested |
| Turncoat | C | extended | added 9 Dec 2026 at the owner's request (looks at up to two cards, passively joins the first non-Centaur one); never tested |
| Whelp | W | extended | added 9 Dec 2026 from the roster candidates (a wolf ally that becomes a Werewolf at dawn if no player holds one); never tested |
| Stray Outrider | W | extended | added 9 Dec 2026 from the roster candidates (the Outrider's twin: same count, passes as one); never tested |
| Yokemate | C | extended | added 23 Dec 2026 to match One Night Ultimate Werewolf's Mason (learns which other players were dealt one); never tested |
| Stargazer | C | extended | added 23 Dec 2026 to match One Night Ultimate Werewolf's Seer (a player's card or two centre cards); never tested |
| Dewreader | C | extended | added 23 Dec 2026 to match One Night Ultimate Werewolf's Aura Seer (learns who looked at or moved a card); never tested |
| Brumby | C | extended | added 23 Dec 2026 to match One Night Ultimate Werewolf's Gremlin (may swap any two players' cards, blind); never tested |
| Night Mare | C | extended | added 23 Dec 2026 to match One Night Ultimate Werewolf's Insomniac (sees its own card at the night's end); never tested |
| Groom | C | extended | added 23 Dec 2026 to match One Night Ultimate Werewolf's Beholder (sees the seers' cards at the night's end); never tested |
| Torchbearer | C | extended | added 23 Dec 2026 to match One Night Ultimate Werewolf's Revealer (looks at a card; a Centaur's is shown to everyone at dawn); never tested |
| Yearling | C | extended | added 23 Dec 2026 to match One Night Ultimate Werewolf's Villager (no power); never tested |
| Mule | C | extended | added 23 Dec 2026 to match One Night Ultimate Werewolf's Hunter (takes its vote target down with it); never tested |
| Warder | C | extended | added 23 Dec 2026 to match One Night Ultimate Werewolf's Bodyguard (its holder's vote target cannot be eliminated); never tested |
| Moonstruck | C | extended | added 23 Dec 2026 to match One Night Ultimate Werewolf's Cursed (a Werewolf's vote turns it into a Werewolf); never tested |
| Sire | W | extended | added 23 Dec 2026 to match One Night Ultimate Werewolf's Alpha Wolf (swaps a player's card with a centre Werewolf); never tested |
| Blinkered Sage | W | extended | added 24 Dec 2026 as the rival of the Moonsage: passes as a Sage but reads nothing, so it must invent; not yet played |
| Keen-Eye | W | extended | added 23 Dec 2026 to match One Night Ultimate Werewolf's Mystic Wolf (a Werewolf who may see a player's card); never tested |
| Sleeper | W | extended | added 23 Dec 2026 to match One Night Ultimate Werewolf's Dream Wolf (a Werewolf the pack knows, who learns nothing); never tested |
| Show Pony | C | extended | added 24 Dec 2026: its count checks who really looked at it; not yet played |
| Day Mare | C | extended | added 30 Dec 2026: the Assayer's question asked in the discussion, once the talk has shown which two players to ask about; not yet played |
| Signet | C | extended | M3 coarse only (2 games); needs a seal forger |
| Gleaner | C | extended | results contaminated by the Gleaner leak (before 13:00 UTC); Q4 copiers talk-dead (path 1.0); see question 2 |
| Phoenix | P | **primary** | (a)(c) the Pyre's core; in two of the three top rosters |
| Kindler | P | **primary** | (c) the Pyre's plain card (knows the Phoenix); the base of every Kindler variant |
| Lure | P | **primary** | (a) Q3, PY6, D6, P7, M2; strong (the dressed-Phoenix line), with the `lureSparesPhoenix` option available |
| Ember-Carrier | P | **primary** | (a) P7 "ember", the best single scenario of the study (all three teams won one night); PE6 swept, so change 8 suggests pairing it with another mover |
| False Witness | P | extended | PF6 swept 5-0 |
| Heavy Hand | P | extended | never tested |
| Heir | P | extended | never tested |
| Cuckoo | L | extended | never tested (a random egg when unheld; in the default recommended deck) |
| Oxpecker | L | extended | never tested (in the default recommended deck) |

## Decisions taken (owner, via the coordinator)

1. **Hush** is promoted to primary at the owner's request, despite its untested record; see its row above.
   On 23 December the owner also approved the **Pale Foal, Cutpurse, Ostler and Wrangler**, on the results in
   `docs/research/roster-candidates.md`, section 16. No recommended preset changed.
2. **Copiers.** Echo stays primary and Gleaner extended.
3. **Mirage** stays primary and **Moon-Thief** extended.
4. **Dun Centaur** stays extended.
5. **"Use the recommended deck"** (since presets: the built-in presets and "Recommended for N players" in the
   lobby's Presets control, see "Presets" in [architecture.md](../architecture.md)) now deals the research's leading decks, all primary-only (`RESEARCH_DECKS` and
   `recommendedDeck` in `shared/roles.ts`):

   | Players | Deck (3 centre cards) | Source |
   |---|---|---|
   | 5 | Two-Foal Pale Pyre: werewolf, palefoal, phoenix, lure, sage, rustler, centaur ×2 | the best 5-player roster (23 December, [gbo1](../research/results/gbo1.md)) |
   | 6 | PY6: werewolf ×2, phoenix, lure, sage, moonsage, rustler, centaur, pickpocket | the 6-player roster |
   | 7 | Shadow Court K7: werewolf ×2, moonsage, strayherder, sage, herder, rustler, sentry, centaur ×2 | the two-team roster |
   | 8 | Pyre Eight with the Hollow Sage: werewolf ×2, phoenix, lure, embercarrier, sage, hollowsage, echo, sentry, centaur, rustler | see below |

   **8 players is not solved.** The 8-player deck is the best primary-only candidate: the 8-player session's M2
   "Pyre Eight", with the Hollow Sage in place of the Moonsage (that session's own amendment) and 3 centre cards. It
   is untested as is.

   For other table sizes and centre counts, the deck for the nearest size is trimmed or topped up from primary cards:
   - the Phoenix and Lure leave together;
   - a Herder never comes without a Stray Herder;
   - a card already in the deck is not added again, except extra Centaurs and Werewolves.

   A test checks every size from 3 to 12 players with 3 to 6 centre cards. The old preset survives as
   `legacyRecommendedDeck` for the simulation stage generator (`sim/tournaments/make-stages.ts`), so regenerated
   tournament files do not change.

## Writing a role's text

A role should be quick to say. A small change of logic that makes the text shorter, and keeps the role balanced, is an
improvement. When adding or changing a role:

- `card` is at most 44 characters; `rules` is one to three short sentences, about 25 words for the role's own part.
- Say only what THIS card does. What every wolf ally, Kindler, pack card or copier shares is written once in
  `shared/roles.ts` (`ALLY_KNOWS`, `ALLY_COUNT`, `KINDLER_RULE`, `PACK_RULE`, `COPY_RULE`) and added for you.
- Edge cases (order inside a stack, what noise does, what a copy of a copy is) belong in the rules reference, which
  generates them from the role's data. Put one in `rules` only if a player would play differently for knowing it.
- "Whoever holds this card" marks a power that moves with the card; "you" marks what the player dealt it does.
- If the text needs an "unless" or an "except", first ask whether the logic can lose it.
