# The card library: primary and extended

The game has 50 roles, which is too many to scan when building a deck. Each role has a `library` field in
`shared/roles.ts`:

- **primary**: a lean set of 18 roles, chosen from the balance research. The deck builder, the roles gallery and the
  palette's add-role page offer these first.
- **extended**: every other role. They are not deleted and they are fully playable. One click ("Show full library
  (N more)") reveals them in place, grouped and marked "extended". A deck that already holds an extended role always
  shows it, and a search in the deck builder looks through every role.

Agents see the same split. The rules reference (`rules_read`, generated into `docs/rules-reference.md`) names each
card's library. `setup.addRole` accepts any role id.

The viewer's choice (primary or full) is remembered per browser in `localStorage` (`cw.fullLibrary`). It is the same
setting in the deck builder, the gallery and the palette, and an unavailable storage simply starts with the primary
set. Code: `src/app/library.ts`. Tests: `shared/library.test.ts`. The tests check:

- the primary set holds 14 to 18 roles;
- every team has a basic kit;
- no twin is offered without its original;
- no Herder is offered without a Stray Herder;
- the research's leading decks for 5 to 8 players use only primary cards.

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
| 5 | Little Pyre: werewolf ×2, phoenix, lure, sage, rustler, sentry, centaur | the best 5-player roster |
| 6 | PY6: werewolf ×2, phoenix, lure, sage, moonsage, rustler, centaur, pickpocket | the 6-player roster |
| 7 | Shadow Court K7: werewolf ×2, moonsage, strayherder, sage, herder, rustler, sentry, centaur ×2 | two teams |
| 7 | P7: Pyre plus ember | the best single scenario of the study |
| 8 | Mirror Hall: Hollow Sage, Dun Centaur, Spooker | 8 players is not solved |

The 8-player row is the exception: Mirror Hall uses the Dun Centaur, which stays extended (question 4 below).

## Every role

Primary roles: 18. Extended roles: 32.

| Role | Team | Library | Evidence (one line) |
|---|---|---|---|
| Werewolf | W | **primary** | (c) the baseline wolf; in every leading roster |
| Moonsage | W | **primary** | (a) in PY6, K7 and Q1D; the research's "model card" (calibration F) |
| Hollow Sage | W | **primary** | (b) recommended as the default Sage twin at 7+ seats: the 8-player duel went from 5-0 to 4-1 (H1) |
| Stray Herder | W | **primary** | (a) K7; (pairing) the only thing that makes a Herder contestable (change 3) |
| Spooker | W | **primary** | (a) Q1D, S7 (path 3.8), M1HS; uncheckable direction is a model credibility card |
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
| Fogbank | W | extended | coarse only (M5 Fog); calibration "noise" |
| Poacher | W | extended | not in any roster; calibration "W: helps the Centaurs more than the wolves" |
| Counterfeiter | W | extended | SE6 rejected (parity bloc), M3 coarse; needs a Notary or Signet |
| Hush | W | extended | results contaminated by the Hush harness bug (a cut AI never returned: G7, M3); fixed but not yet retested in a full game; after-talk power in the vote phase (CR-2) |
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
| Cutpurse | C | extended | Q2 Three Hands (5p #2) had talk-dead classes (F4, F7 degenerate, 15 of 20 unanimous); X7 Thieves |
| Drifter | C | extended | coarse only (TW6c, SO6, GL6, all rejected rosters) |
| Latecomer | C | extended | Q2 (talk-dead classes), PY6L swept 5-0 |
| Chiron | C | extended | never tested (in the default recommended deck only) |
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

## Questions for the owner

1. **Hush** was on the starting list. Its only results are contaminated by the harness bug, and its vote-phase cut is
   an after-talk power. It is extended for now. Promote it once one clean game confirms the fix?
2. **Copiers.** Echo is primary because it appears in two carried-forward rosters (M7, M2). Gleaner is extended:
   its results predate the leak fix, and the copier roster Q4 was talk-dead. Keep that split, or treat both alike?
3. **Mirage and Moon-Thief.** Mirage is primary (the 7-player session's recommended M7 card). Moon-Thief is extended
   (no roster; its day swap is off by default).
4. **Dun Centaur** is in the best 8-player decks, but 8 players is unsolved, so it is extended. Promote it?
5. **The "Use the recommended deck" preset** (`recommendedDeck` in `shared/roles.ts`) was not changed. It still
   includes extended cards: Whisperer, Chiron, Cuckoo, Farrier, Drifter, Latecomer, Tracker and Oxpecker. Those cards
   will show in the deck builder because they are in the deck. Should the preset switch to the research's leading
   decks (Little Pyre at 5, PY6 at 6, K7 at 7), which are primary-only? This touches game defaults and the
   simulations, so it is left for a decision.
