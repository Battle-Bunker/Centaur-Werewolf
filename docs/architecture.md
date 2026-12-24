# Architecture

## The game

`players + centre` cards are dealt (3 to 6 centre cards, a room setting): one to each seat, the rest face down in the
centre. The night is **planned, then resolved**: for one planning time (a single timer, ended early when every
player is ready) each player writes the rules of their night action; then the whole night resolves at once, every
night action of the deck in the table's night order (the derived default, or the host's own), whether a player holds a
card that performs it or not. Nothing is decided live except a copier's choice of what to copy, made during planning.
Dawn publishes the proclamations and the egg and tells a bitten player or an Heir whose card became a Phoenix. Then the **discussion** (chat, ready toggles, a Moon-Thief may queue a swap, a Hush may cut a player off),
then a separate timed **vote** phase, then the count. You win or lose by the card you **hold** at the count (unless you
were bitten), which may not be the card you were dealt.

Phases: `lobby → night → day (discussion) → vote → ended`. Table talk belongs to one game (`talkGame` in
`convex/scope.ts`, stamped on each message as `game`): every view shows the current game's only, the result still shows
the finished game's, and it starts afresh when the table returns to the lobby (whose chatter belongs to the next
game). Older messages stay stored. Discussion ends by its timer, the host, or when every
seated human is ready; the vote by its timer (20 s default) or when every seated human has voted.

The rules come from [docs/design/synthesis.md](design/synthesis.md) ("Recommendation") and the binding
[docs/design/owner-directions.md](design/owner-directions.md) (duplicates and twins, stealers, distortion, forged
seals, the vote phase, the Hush and presence). Any card may appear up to 12 times.

### Roster and night actions

"Acts" lists the night actions the card performs, each with its position in the default night order of the full
roster (the order itself, with every action's id, phase and performers, is section 8 of
[rules-reference.md](rules-reference.md)). A twin performs its original's actions.

| Acts | Role | Team | Tags | Night | Win / notes |
| --- | --- | --- | --- | --- | --- |
| pack 7, scent 8 | Werewolf (×3) | Werewolf | wolf pack | Pack + census; alone: scents a team | Team |
| pack 7, scent 8 | Stalking Horse | Werewolf | pack | Pack + census; alone: scents a team | Not a Werewolf. Eliminated: the Werewolf team wins (`decoy`) |
| pack 7, glamour 9 | Glamour | Werewolf | wolf pack | Pack + census; one card shows a chosen deck role to every look until dawn | Team |
| pack 7 | Moon-Thief | Werewolf | wolf pack | Pack + census | Under the `daySwap` rule (off by default): queues a swap of two other players' cards, made as the vote ends |
| pack 7, track 11 | Tracker | Werewolf | wolf pack | Pack + census; one scout's seat and dealt card (a scout: a Centaur-team card that learns something at night, the Foal included) | Team |
| allies 8 | Whisperer | Werewolf | | Told every Werewolf's seat, nothing else | Team |
| egg 16 | Cuckoo | Loner | | Looks at a card; lays a public egg on a seat (random at dawn if unheld) | Holder wins if the egged seat falls and they do not |
| read 17 | Sage | Centaur | seer | Reads a player's card | Team |
| glance 19 | Centaur (×4) | Centaur | | Looks at a centre card | Team |
| proclaim 20 | Herald | Centaur | seer | Proclaims "at least one of these two centre cards is a <role>", published at dawn | Needs a Forger |
| forge 21 | Forger | Werewolf | | Sees the Herald's proclamation; forges one of the same form, published with it | Needs a Herald and dawn proclamations |
| rustle 23 | Rustler | Centaur | | Peeks at a player; may trade (conditional) | Team |
| shoe 27 | Farrier | Centaur | | Peeks at a centre card; may give it to self or clockwise | Team |
| stampede 28 | Spooker | Werewolf | | Rotates three cards, unseen | Team |
| count 29 | Herder | Centaur | seer | Counts wolf cards in the centre (truth, never glamoured) | Team |
| bond 30 | Oxpecker | Loner | | Looks at a player and bonds to that seat | Holder wins exactly when the bonded seat wins (after the curse) |
| watch 32 | Sentry | Centaur | | Learns whether own/neighbours' cards moved | Team |
| pack 7, listen 33 | Eavesdropper | Werewolf | wolf pack | Pack + census; names a non-pack night role and copies its holder's night (or a ghost result) | Team |
| pack 7, bite 34 | Biter | Werewolf | wolf pack | Pack + census; looks at a true card, may bite (conditional): the seat joins the Werewolf team at dawn | Team |
| – | Chiron | Centaur | | – | Vote counts twice |
| – | Signet | Centaur | | – | One nameless message sealed "the Signet" |
| glean 1 / echo 2 | Gleaner / Echo | Centaur (until copying) | | Copies a centre card / a player's card (`adopt`), live during planning; then performs the copied card's actions right after that card's entry | As the copied role |
| kin 4 | Phoenix | Pyre | phoenix | (Only under `phoenixKnowsKindlers`: learns the Kindlers) | The Pyre wins if its holder is eliminated |
| brood 3 / brood 3, lure 5 / brood 3, carry 6 | Kindler, Lure, False Witness, Ember-Carrier, Heavy Hand, Heir | Pyre | kindler | Group action "The brood gathers": where the Phoenix was dealt, who the Kindlers are; then the Lure (a chosen card distortion) and the Ember-Carrier (a blind swap) act on their own | Pyre; per kind: Lure (card distortion), False Witness (forged seal), Ember-Carrier (blind night swap of two players' cards), Heavy Hand (double vote), Heir (becomes Phoenix if none is held at dawn) |
| wisp 10 | Will-o'-Wisp | Werewolf | | Distorts a card: a random wrong role to every look | Team |
| veil 12 / fog 13 | Mistweaver / Fogbank | Werewolf | | Veils a player's centre looks: a chosen / random wrong role | Team |
| attest 18 | Notary | Centaur | seer | Reads two players' cards | Day: one nameless sealed report "at least one of A's and B's cards was a <role>" (`chat: "report"`) |
| poach 22 | Poacher | Werewolf | | Must swap with a player, then looks at the new card | Team (its card's team goes to the victim) |
| steal 24 / lift 25 / drift 26 | Cutpurse / Pickpocket / Drifter | Centaur | | May swap (then look) / must swap blind / must swap with a centre card (then look) | Team |
| lateswap 31 | Latecomer | Centaur | | Must swap blind with a player, late | Team |
| read 17 | Moonsage | Werewolf | | The Sage's action at the Sage's entry | Ally; looks show a Sage |
| glance 19 | Dun Centaur | Werewolf | wolf | The Centaur's action at its entry | A Werewolf outside the pack |
| proclaim 20 | Pale Herald | Werewolf | | A Herald's proclamation at the Herald's entry | Ally; looks show a Herald |
| rustle 23 | Dusk Rustler | Werewolf | wolf | The Rustler's script, at its own entry right after it | A Werewolf outside the pack |
| count 29 | Stray Herder | Werewolf | | The Herder's count at its entry | Ally; looks show a Herder |
| – | Counterfeiter | Werewolf | | – | Day: one forged seal (Signet text or Notary report) |
| – | Hush | Werewolf | | – | Day: once, cut a player off (a blackout seat effect) |

Every wolf ally outside the pack (Moonsage, Stray Herder, Spooker, Hush and the rest; `knowsWolves` in
`shared/roles.ts`) also performs the group action `allies` right after the pack wakes: it learns which seats were dealt
Werewolf cards, and the Werewolves learn nothing of it. The Poacher is the one exception, because it trades its card away.

Retired: Sagittarius (a published role in substance), Augur (folded into the Cuckoo), Hybrid (folded into the Oxpecker)
and the Forger's unsigned chat message (`chat: "unsigned"` stays a primitive no card uses; its command is gone).

### Rule settings

Table-wide variants are room settings (`shared/settings.ts`), set by the host with `setup.setRule { rule, value }` in
the lobby, shown in both views and described in the MCP rules text. A game copies them into `GameState.rules` at the deal.

| Rule | Default | Values | What it does |
| --- | --- | --- | --- |
| `bloodPrice` | true | bool | Centaurs win only if more wolf cards than Centaur-team players are eliminated |
| `census` | `"all"` | all / three / off | What the pack learns of the roles dealt to the centre |
| `dawnProclamations` | true | bool | Proclamations published together at dawn in random order (required with a Herald or Forger) |
| `biteNamesBiter` | true | bool | Whether the bitten player is told the Biter's seat |
| `eavesdropGhost` | true | bool | Unheld named role: a ghost result from the Eavesdropper's seat, or nothing |
| `daySwap` | false | bool | The Moon-Thief's vote-lock swap (off: abilities should not rewrite the result after the talk) |
| `thiefMinPlayers` | 7 | 3–12 | Smallest table that may hold a Moon-Thief (with the day swap on) |
| `eliminationVotes` | 2 | 2–4 | Votes needed (with the most votes) to be eliminated |
| `chatDuringVote` | false | bool | Chat stays open during the vote phase |
| `cutSeconds` | 60 | 15–180 | Length of a Hush's cut |
| `cutDuringVote` | false | bool | A Hush may cut during the vote, and a cut may run into it |
| `phoenixKnowsKindlers` | false | bool | The Phoenix learns the Kindlers' seats |
| `burningDeniesWolves` | true | bool | A burning denies the Werewolf team; Centaurs keep only a Blood-Price win |
| `pyreFallback` | `"kindler"` | kindler / none | With no Phoenix held, a Kindler's elimination is the burning, or the Pyre cannot win |
| `kindlerHunt` | true | bool | With nobody on the Werewolf team, the Centaurs win by eliminating a Kindler without a burning |
| night order | derived | a list of entries: `"<action>"` or `"<action>#<k>"` | Not a rule value but a setting of its own (`settings.nightOrder`): the order the night's entries resolve in, with stacks kept or unpacked. See "Night actions and the night order" |
| required cards | none | per team, a list of role ids | Not a rule value but a setting of its own (`settings.mustDeal`, `shared/mustDeal.ts`, `setup.setMustDeal { team, roles }`): at least one of a team's listed roles is dealt to a player. `shuffleDeck` reshuffles until every set is met; roles not in the deck are ignored; a fixed deal's exact `cards` are dealt as given |
| `nightNoise` | 0 | 0–100 (%) | Roughly the chance that a night look at a card shows a random card of the deck instead: card views only, except a copied card (see "Night information") |

Timers (`setup.setTimer`): night planning (`dusk`, default 60 s, 10–600), discussion, vote (default 20 s, 5–120). There is no per-turn timer: a preset that still carries `turnSeconds` loads, and the value is dropped.

`LEGACY_RULES` (Blood Price, census and dawn proclamations off) is the control arm for play-tests.

### Presets

A **preset** is a named snapshot of everything a host configures before a game: the deck (the roles, their counts and
their order), the number of centre cards, the four timers, every rule setting, and any setting added later (a custom
night-action order is an ordinary room setting and is carried like the rest). `shared/presets.ts` holds the format,
`shared/presetLoad.ts` the loading, `convex/presets.ts` the storage.

```json
{ "v": 1, "name": "Friday night",
  "config": { "deck": ["werewolf", "werewolf", "phoenix", "…"], "centerCount": 3,
              "duskSeconds": 60, "daySeconds": 300, "voteSeconds": 20,
              "rules": { "bloodPrice": true, "nightNoise": 15, "…": "every rule, not only the changed ones" } } }
```

- **Captured generically.** `snapshotConfig(room.settings)` copies the room's whole settings object (with defaults
  made explicit, so a preset keeps its meaning if a default changes). Nothing lists the settings by hand: a field
  added to `rooms.settings` is in every preset saved after it. The only exclusion is `NOT_IN_PRESET`.
- **Not part of a preset: play-test scenarios.** A fixed deal (`setup.fixDeal`: seating, cards, the deal seed and the
  night seed) belongs to one table and one set of players. It is never saved, never exported, refused if a pasted
  preset carries one, and left exactly as it is on the table when a preset is loaded.
- **Loading is tolerant, and validated as manual changes are.** `preset.load` goes through the dispatcher (host only,
  lobby only). Each value is then checked by the registry entry of the command that would set it by hand
  (`setup.addRole` per card, `setup.setCenter`, `setup.setTimer`, `setup.setRule`: its zod schema, then its
  `available` check); a setting with no command of its own is accepted if the database schema for `rooms.settings`
  can hold the value (`settingAccepts`, read from `convex/schema.ts`, so nothing is listed twice). What fails is
  skipped and returned in `dropped` with its reason ("the card "sagittarius": no longer in the game"), and the app
  shows the list. A setting the preset lacks takes a new room's value. A deck that does not fit the table loads anyway;
  the lobby's usual guidance ("Take 3 out", "Before you can start…") and the result's `deckProblem` say what to fix.
  A setting that needs more than a check of its shape (the night order: do the ids exist?) adds one line to `FIELDS`
  in `shared/presetLoad.ts` naming its command.
- **Versions.** `v` is `PRESET_VERSION` when written. `MIGRATIONS[n]` turns a version-n configuration into n + 1 and
  is needed only when a stored setting is renamed or changes meaning: an added setting needs none (old presets take
  its default), nor does a removed one (the load skips it). A preset written by a newer version loads with what this
  version knows.
- **Text.** `preset.export` returns a preset as a compact code (`cwp.` and URL-safe base64 of the JSON: one unbroken
  token) and as JSON. `preset.import { text }` saves one to the caller's presets; `preset.load { text }` loads one
  without saving. All text from outside goes through `parsePreset` → `checkPreset` as untrusted input: bounded length
  (16 000 characters), configuration size (8 000 bytes) and depth, no `__proto__`-style keys, a cleaned one-line name,
  and only `v`, `name` and `config` are kept. Whether the cards and settings inside exist is decided by the load.
- **Storage and ownership.** The `presets` table: `owner`, `name`, `version`, `config`, `updatedAt`. A person keeps
  at most 30, with names unique without regard to case. `ownerKey(me)` in `convex/presets.ts` is the one function
  that decides who owns a preset; every read and write of the table goes through it, and a preset that is missing
  and one that is someone else's get the same answer. The owner is the signed-in person (`players.user`,
  [auth.md](auth.md)), so presets follow them to every table and browser, and every `preset.*` command needs
  sign-in like any other. Presets saved before sign-in were keyed by the browser (`browser:<token>`): the app, once
  signed in, sends the old `cw.token` it still holds in localStorage to `presets.claimLegacy`, which re-keys every
  such row to the user's id (the token is a secret only that browser had, so it proves ownership; a name the person
  already uses gets a number), and then forgets the token. Until a browser has done that, its old presets are simply
  not listed; nothing is lost.
- **Built-in presets** (`BUILT_IN`, read-only): the research decks of `RESEARCH_DECKS` with their recommended rules
  (the usual rules; "Blood Price counts the condemned" at 6 and 8 players): Two-Foal Pale Pyre (5), Pyre Six and Assayer Six (6), Shadow
  Court (7), Pyre Eight (8), and `builtin:recommended`, which follows the table (the deck for its size, trimmed or
  topped up by `recommendedDeck` for other sizes and centre counts). A built-in names the deck, the centre and the
  rules and leaves the timers alone. `setup.useRecommended` IS `preset.load { preset: "builtin:recommended" }`: there
  is one way to start from a recommended setup, and the lobby offers it as the first entry of the Presets list.
- **The room remembers** which preset its setup came from (`rooms.preset`: the name, where from, and the
  configuration as it was then). Both views report it with `modified` (the current configuration differs) and whether
  the setup has a custom night order.
- **Assistants.** A connection with the account permission `presets:read` may `preset_list` and `preset_export` (its
  person's presets and the built-in ones; with a grant to a room, the table's view of them); with `presets:write` it
  may import, rename, duplicate and delete them, and with a grant to a room also `preset_save` the table's setup; with
  a host grant it may `preset_load`.

### How a game is decided (`resolveVote`)

The exact, current order and every card's entry are in [docs/rules-reference.md](rules-reference.md) (generated from
the engine). In short: the Moon-Thief's swap (day-swap rule only) → tally (held-card weights) → teams (bitten
→ Werewolf) → main result (decoy; the Kindler hunt when nobody is on the Werewolf team; no Werewolf held; Blood Price) → the burning (a Phoenix holder eliminated: the Pyre
wins; by default it denies the Werewolf team, and the Centaurs keep only a Blood-Price win) → loners (Cuckoo, then
Oxpecker) → one "why" sentence per seat. Copies are applied first: `resolveVote(heldRoles(state), …)`.

The outcome also says, per eliminated seat, how its death counted (`outcome.counted`: as a Werewolf, as a
Centaur-team card, not counted under "Blood Price counts the condemned", or for neither side, as a wolf ally such as the
Moonsage does), and `countLine` gives the tally ("1 Werewolf to 1 Centaur-team card"). The result screen's "Eliminated"
section reads these; nothing is worked out again in the UI.

### The game log (`gameLog`)

Nothing about a game is overwritten or thrown away. Every mutation is built with convex/recorded.ts, which adds each
change it makes to `rooms`, `players`, `messages`, `suspicions` and `aiTurns` to the `gameLog` table, in the same
transaction. One row holds what was done (`acts`: the command as sent, by whom, or the timer that ran out), the time,
the commit the server ran, and every stored value that changed. Rows are never changed or deleted, not by Play again,
an abandoned game, a player leaving or the room closing. The lobby's rows belong to the game that follows.

`replay` (shared/gameLog.ts) rebuilds a game after every row, and checks a hash of the room at each. It applies stored
values and never runs the rules, so later rule changes do not alter an old game. Whatever a player's screen showed
follows from that state: tests/game-log.test.ts rebuilds each step of a game in an empty database and compares every
player's view with the one they had.

- It holds hidden information. No player is ever served it; read it with the deploy key (docs/gym/GAMEDB.md, `sync --app`).
  An all-AI game's runner may fetch it once the game has ended (`POST /ai/log`) and saves it as `gamelog.jsonl`.
- Left out: secrets, video-call bookkeeping, and heartbeats, except a return after a gap while a game is
  being played.
  An AI turn's full prompt and reply stay on its `aiTurns` row. Not stored at all: speech and video, drafts not sent,
  what a player merely looked at or dragged on their own screen, and commands the server refused.
- A value edited by hand in the dashboard is not logged, and replaying that game then stops with an error.

### The round record (`roundResults`)

A room keeps only its current game, so when the vote is counted (convex/game.ts `endVote` → `recordRound`) one row is
added to the `roundResults` table: room code, round, time, each seat's player name, dealt card, final card, team, vote
and how its elimination counted, the eliminated seats, the winners, the headline and a snapshot of the rules and deck.
Rows are never changed or deleted (not by Play again, not by a re-deal). Read them with (add `--prod` for production):

```sh
npx convex data roundResults --limit 20                    # the 20 newest, readable
npx convex data roundResults --format jsonl | grep '"code":"RGXJ"'   # one room's games, one JSON row each
```

## Roles are data

What a role does at night is not written on the role: it references **night actions** (next section), and its script
is the steps of those actions in order (`RoleDef.steps` is derived, never written). A night action is a script of
**steps**; a step may ask for targets (`pick`), name a role (`names: "deck" |
"nightNonPack"`), be optional, apply only when alone (`onlyIfAlone`), and applies **effects**:

| Effect | Meaning |
| --- | --- |
| `look` | See the card, or its team, at slots, as it is at that moment (glamour fools everyone but the Werewolf team) |
| `swap`, `rotate` | Cards move, carrying their tokens (glamour) with them |
| `learnSeats` | Which other seats were dealt a tagged role (all, or a random few) |
| `learnMoved` | Whether nearby cards moved tonight |
| `announce` | A public proclamation "at least one of these two centre cards is a <role>" (at dawn under `dawnProclamations`) |
| `count` | How many tagged cards lie in the centre (truth) |
| `census` | The roles dealt to the centre, per the `census` rule |
| `distort` | target card (a token that travels with it) or viewer (their centre looks), value chosen or random: looks show a wrong role tonight |
| `witness`, `forge` | See a role's proclamations tonight; add a forged one published as that role's |
| `overhear` | Copy what the holder of the named role learned (first clockwise), or a ghost result |
| `bite` | The target seat joins the Werewolf team at dawn unless its card is already on it |
| `mark` | Bind a seat to the actor's dealt card (public at dawn, or private): the egg, the bond |
| `adopt` | Become a copy of the card at the first pick, as it was dealt (only in an action of the copy phase) |

Twins (`twinOf`, `looksAs`) reference their original's night actions, as actions of their own (`mirrors`), by default right after the original's. Cards are instances (`inst`, `cinst`,
`instRole`), so marks follow the physical card whatever the number of copies. Look order: twin disguise, latest card
distortion, viewer veil; the Werewolf team's looks and counts see the truth.

Role flags the resolution reads: `win` (`eliminated`, `drawsVotes`, `markEliminated`, `markWins`), `decoy`, `curse`,
`metamorph`, `vote` (weight; `protectsTarget` and `takesTargetDown` remain primitives no card uses), `chat`, `dayPower`.
Tags: `wolf` counts as a Werewolf at the count; `pack` wakes with the pack and gets the census; `seer` is the
Tracker's quarry; `phoenix` and `kindler` mark the Pyre (the brood learns them).

Slots are named relative to the actor (`self`, the nth pick of this step, the nth pick of an earlier step, the next
seat clockwise from another slot), so one engine runs every role. Because steps are data, the plan builder, the
forced-random mover, the journal, the table's click targets and the post-game log need no role-specific code.
`dawn()` runs after the last entry: random egg for an unheld Cuckoo, Heir conversions, the bite notice, shuffled proclamations.

### Night information (`inform`)

Everything a player is told at night goes through one engine function, `inform(state, rng, info)`, on its way to the
journal: each card of a `look` as `{ kind: "card", truth, shown }`, and every other kind (seats, movement, count,
census, witness, overheard copy, proclamation, copy notice, dawn notices) as the journal event it becomes. The
`nightNoise` rule lives there: with that chance a card view reports a card drawn uniformly from every card of the deck
in play (nothing excluded, so it may match the truth; a team-only look reports the drawn card's team), from the game's
own generator, so seeded scenarios replay and at 0% nothing is drawn. **Noise affects card views only** (the owner's decision): every other kind passes through unchanged. A new
`LogEvent` that informs a player is added to `InfoEvent` and gets its case there.

One kind of card view is exempt: a look that feeds an engine action on that same card which spares it. That is a
property of the effect, declared in `actsOnCard` (`shared/roles.ts`), not a list of roles: `adopt` acts on the true card
at its step's first pick and spares it (the copier then plays that card's script, so it is told the card it became);
`bite` also acts on the true card but does not spare it (the owner's rule: actions operate on the real card whatever
the player believes, and inferring noise from an outcome is fine). The engine marks such a view `spared`; `inform` then returns it
untouched and draws nothing. A ghost result (the Eavesdropper's own look when nobody holds the role) copies nothing,
so its looks are not spared.

Noise changes only what is told (journal, team-only looks, the branch a conditional plan takes); what the game does
with a card (bite, count, win) follows the truth. A look that noise changed keeps the truth in `LogEntry.hidden.noise`
(per card: what the look would have shown without noise) beside `hidden.truth`; a draw that changed nothing leaves no mark.

**To add a role:** add an entry to `ROLES` in `shared/roles.ts` (with its `card` description, and `night: [...]` naming
the night actions it performs: existing ones, or new ones, see "To add a night action" below), a colour in
`src/cards/palette.ts` and a silhouette `src/cards/silhouettes/<id>.svg` (see [design/avatars.md](design/avatars.md)). If it needs a
new primitive, add an `Effect` kind, its case in `applyEffect` (`shared/engine.ts`) and a sentence in `shared/text.ts`.
A queued step that turns out not to happen logs a `void` entry, and a conditional decision records the branch it took
(`LogEntry.cond`). What only the post-game log may show goes in `LogEntry.hidden` (views strip it until the end).

## Night actions and the night order

Night actions are entities of their own (`shared/nightActions.ts`), separate from the characters that perform them:

```ts
interface NightAction {
  id: ActionId; name: string; description: string;   // the name and description are public: never who performs it
  steps: StepDef[];                                  // the script, built from the effect primitives
  phase: PhaseId;                                    // the first reason it sits where it does
  after?: OrderLink[]; before?: OrderLink[];         // constraints against named actions, each with its consequence
  group?: true;                                      // one slot performed by every member together
}
```

A character references the actions it performs, in the order it performs them (`RoleDef.night`): none (Chiron), one
(Sage: `["read"]`), or a group action and then its own (Glamour: `["pack", "glamour"]`). Several characters may
reference the same action (`read`: Sage, Moonsage, Hollow Sage). Who performs an action is always read from the roles
(`performersOf`, `ownActions` in `shared/nightOrder.ts`), so an action can be given to a new card without touching it.

**Granularity.** One action per character. A multi-step action (peek, then decide) is one action and is never split.
A character has a second action only when it takes part in a **group action** and also acts alone: a pack card meets
the pack (`pack`) and later performs its own action. No character has more than one action of its own (a test says so).

**Group actions** (`group: true`: `pack`, `brood`) are one entry with one slot, performed by every member together:
the pack meets once, the brood gathers once. A group is not a stack and cannot be unpacked.

**Stacks.** Every card of the deck that performs an action forms that action's stack: one entry of the order,
"Peek and trade ×2". The host may unpack a stack into single copies (`"rustle#1"`, `"rustle#2"`) placed at different
points of the night, and re-stack it. Which card instance is which copy is bound at the deal, at random under the
seed (`GameState.bind`, from the night seed when one is fixed, else the deal seed), never by seat order.

**Read-only or mutating** is derived from an action's effects (`isMutating`: swap, rotate, distort, bite, mark,
adopt, announce, forge), never declared, and a test pins the classification of every action.

- A read-only stack resolves simultaneously: every holder reads the same table, the log lists them by seat, and no
  view can tell one holder from another. Unpacking one changes nothing but its place (the editor says so in a note).
- A mutating stack resolves one after another in the bound order. Until the result, no view carries the place of a
  player within the stack; the post-game log shows the true order (`LogEntry.hidden.instance`).

**How the special cases map onto actions.**

- *Copiers.* A copy action (`glean`, `echo`) is the only kind that may `adopt` (a test enforces it structurally), and
  copy actions sit in the **copy phase**, the first block of every order: they can be reordered among themselves but
  nothing else may come before them (the one `block` rule). A copy is not resolved with the night: it happens **live,
  during planning**, the moment the copier chooses, against the board as dealt, and the copier then writes the copied
  card's rules in the time that is left. A copier that has not chosen when planning ends copies at random and plays
  the fallback rules it wrote for that card, if any (`adoptPlans`).
- *Where a copy acts.* Right after the last entry of the copied card's action ("always run their actions right after
  the original card"); several copiers of one card act in the order of their copy entries. A copy of a group member
  joins the group at the group's slot. `actorsOf(state, entry)` returns them as `{ seat, as }`.
- *A copier that copies a copier* gets no action: it becomes a non-acting member of that card's team. There is no
  chain, including two copiers copying each other (`adopt` takes the card as dealt, `instRole`).
- *Shadow twins* and other mirrors perform copies of the original's actions (`<action>-<role>`, MIRRORS), each with its own entry, by default right after the original's.
- *Bitten players* have no action of their own: the bite is the last step of `bite` and takes effect at dawn.
- *Conditional actions* (the lone wolf's `scent` with `onlyIfAlone`, the Phoenix's `kin` under `ifRule`) keep their
  entry whenever a card that performs them is in the deck; whether a step happens is decided per performer when the
  entry resolves (`stepVoid`), so the order gives nothing away.

**The default order is derived** (`defaultOrder`), not numbered. Every action declares a phase (`NIGHT_PHASES`, in
order: copies; gathering and disguises; looks; steals and swaps; after the moves; late movers; last word) and
constraints against named actions; `ORDER_RULES` adds the constraints that hold between whole classes of action,
derived from their effects and performers (copies before everything; a group before its members' own actions;
disguises before the looks they fool; looks before moves; moves before the reads of their aftermath, the late mover,
the watch and the bite; everything before the overheard copy). The default is a stable topological sort (Kahn) of the
deck's actions over all of these. Tie-break: the earliest phase, then the action declared first in `NIGHT_ACTIONS`;
contradictory constraints fall back to the same tie-break, so the result is always deterministic.
`shared/nightActions.test.ts` pins the order for the full roster and checks it against the wake order the game had
before actions existed, for the roster and for hundreds of random decks.

**A table's own order** is the room setting `settings.nightOrder: string[]` (absent = the default): a list of
entries, each an action id (a stack or a group) or `"<action>#<k>"` (copy k of an unpacked stack). The host sets it
through the registry (`setup.setNightOrder { order }`, `setup.moveNightAction { action, position }`,
`setup.unpackNightAction { action, unpack }`, `setup.resetNightOrder`), so the server, the Advanced panel, the palette,
presets (`NIGHT_ORDER_KEY`, and a `FIELDS` entry in `shared/presetLoad.ts` that loads it through
`setup.setNightOrder`) and the MCP tools all have it. `nightSchedule(deck, custom)` gives the order in force: entries
that are unknown or not in the deck are ignored, a copy index beyond the deck's count is dropped, and an action the
list leaves out (a card added later) goes just before the first listed entry that follows it by default. The order is
validated, not forbidden: `orderIssues` names the consequence of every broken constraint ("Read a card" would look
before "Cast a glamour" casts its disguise…), shown on the row it concerns and returned to an MCP caller; only a
`block` issue refuses the order (`nightOrderProblem`: something scheduled before a copy), and `game.start` checks it
again. At the deal the order in force is copied into `GameState.order`, and it is part of the scenario fingerprint
(`shared/fingerprint.ts`) whenever it is not the default.

**What is public.** The order of the deck's entries, and which cards of the deck perform each, are public (the deck
is). Who holds those cards is not: the Advanced panel and the night track are built from the deck and the order alone,
the same for every player. A player's own timeline (`shared/timeline.ts`) places their events at the entry where they
happened: a stacked entry shows no place within the stack; if the host separated the copies, the player sees which
entry theirs was (the host's choice made the difference visible); the rule `revealInstance` (off by default) also
shows the place within a still-stacked mutating stack. Nobody can tell that another player is a copier, or when they copied.

**To add a night action:** add an entry to `NIGHT_ACTIONS` in `shared/nightActions.ts` (id, name, public description,
steps) and reference it from the roles that perform it (`night: [...]`; after the group action, for a group member).
To place it in the default order, give it the `phase` that says why it sits where it does, and declare what must
hold against other named actions with `after` / `before` (each with a `level`, and a `why` that states the
consequence for the host). Within a phase, actions run in the order they are declared, so put the entry where it
belongs among its phase. If a whole class of action must relate to it (anything that looks, anything that moves),
that is a rule in `ORDER_RULES`, written against effects, not ids. Nothing else is declared: stacking, unpacking,
read-only or mutating, the plan editor, the timeline and the rules text follow from the steps. An action every member
performs together is `group: true`; an action that copies belongs to the `copy` phase. Add its id to the pinned order
in `shared/nightActions.test.ts`, regenerate the rules reference (`npx tsx sim/make-rules-reference.ts`), and check
`orderIssues(deck, defaultOrder(deck))` is empty (a test does).

## AI players

A host can seat AI players (`room.addAI`) that play through the same dispatcher as everyone, seeing only their own
seat's view; the server decides when they have a turn (night plan, talk, vote). By day one seat speaks at a time and
has heard all that was said before; words overtaken by someone else's are never posted. Design, drivers, costs and the owner step: [ai-players.md](ai-players.md).

## Presence and the gate

`convex/presence.ts` holds the only two functions that decide liveness and silence:

- `liveness(player, now)`: what other players may see of a player's connection: `online` while the last heartbeat is
  younger than 16 s, else `offline` (bots: `bot`). Heartbeats: the app's `presence.heartbeat` every 5 s, and every
  authenticated MCP call. Both views (`rooms.view`, `agent.view`) go through it.
- `gateOf(game, phase, rules, seat, now)`: may this player emit or receive right now. A **seat effect**
  (`Game.seatEffects`: seat, kind, window, source) closes it; `blackout` (the Hush's cut) refuses everything.

Enforcement, all central: the dispatcher (`dispatch`) refuses a closed seat's calls with one unreachable error,
for every command under a blackout and, for lighter effects, every command whose registry entry is `perceivable`
(every command must declare it; a test fails otherwise). The app view throws the same error to that player; the MCP
endpoint answers a bare HTTP 503. Their heartbeats fail too, so their `lastSeenAt` stops exactly as in a real drop:
others see the same lag before "offline" and the return on the first heartbeat after the window. Nothing about an
effect leaves the server before the game ends (then: `final.seatEffects`, `result.seats[].cutOff`, a log line).
What happens to attempts in the window is the same in both cases: nothing sent is queued or delivered later, a vote not
cast before the vote ends becomes a random one, readiness cannot change. A link that stalls can still hand the server a
command long after it was sent (the Convex client resends it, or the stalled bytes arrive), so every command from the
app carries `sentAt` (the server's clock as the page knows it, from the heartbeat's answer) and the dispatcher judges
the gate at that moment as well as now, and refuses as unreachable anything stamped more than `LATE_SEND_MS` (8 s)
ago, by when the page has said "Not sent" (CR-20). MCP calls carry no stamp: an HTTP request a stalled link delivers
late is judged on arrival.

**Contract for the client.** The client must render the unreachable error and a lost connection identically (keep the
last data, show "reconnecting", keep retrying), and must not queue messages typed while unreachable.

**Video and audio** (LiveKit; [design/video.md](design/video.md)) keep this contract. `convex/media.ts` `accessOf` is
`gateOf` over the phase rule (`shared/media.ts` `mediaPolicy`: closed at night, microphones closed in the vote unless
chat is open). Tokens are minted only by the `media.join` command, through the dispatcher, for the caller's own seat,
and never for a closed seat. `reconcile` (an action run after every phase change and cut, and every second while a
cut lasts) removes a closed seat from the LiveKit room and sets everyone else's permissions. For others, a closed
seat's picture holds its last frame and then dims under "Offline" exactly as on network loss (the client shows no
"left" or "removed" signal); for the closed player, everyone else's pictures hold the same way. Liveness of media
follows `liveness` only. Any new real-time signal (typing, reactions, cursors) is a registry command declared `perceivable: true` or a
stream gated the same way; nothing may read `seatEffects` directly.

## Night timing and plans

The night has one timer. At the deal the server sets `game.planStartsAt` / `planEndsAt` (the `dusk` timer, "night
planning") and schedules `timers.nightEnds`. Players write their rules (`night.planStep`, `night.clearStep`) and say
they are ready (`night.ready`, which nobody else can perceive); when every seated human is ready, or the time is up,
`endNight` resolves the whole night in one mutation: `resolveNight(state, seats, streams, history)` runs every entry
of the order in force, and each actor's script as its plan decides it. The night's length does not depend on the
deck, and nothing in the timing tells who acted.

Resolution is pure and deterministic. Each actor of each entry draws from its own stream, labelled by entry and seat
(`rngFor(game, "night:<entry>:<seat>")`), so one player's rules never shift another's random draws, and a seeded
scenario replays exactly. A step left without a rule is decided uniformly at random among its legal decisions and
marked so in the log; there is nothing to ask later.

A plan is per step:

```ts
interface StepPlan {
  branches: { roles?: RoleId[]; when?: Cond[]; decision: Decision }[]; // the first that applies wins: the card seen
                                                       // earlier is one of `roles`, and every condition of `when` holds
  otherwise?: Decision;                                // everything else; alone, an unconditional decision
}
type Decision = { kind: "pick"; targets: (Slot | VarRef)[]; role?: RoleId | VarRef; random?: { avoid: string[] } }
              | { kind: "name"; role: RoleId | VarRef } | { kind: "do" } | { kind: "skip" };
```

Conditions are sets of cards seen at an earlier step, not fixed categories: "Werewolf team" is a shortcut that ticks
that team's cards; any card can then be unticked, which returns it to Otherwise. A target is a fixed slot or a
**target rule** (`random`, with `targets` empty): drawn when the action resolves among the step's legal targets,
leaving out where possible the seats the actor was told of tonight (`known`: the pack it met, its fellow Kindlers, a
an ally's Werewolves) or the cards it has already looked at (`seen`). The vocabulary per action is a table in section 8
of the rules reference; every character's action can be written as advance rules.

**Variables** (`shared/nightVars.ts`) let a step use what the steps before it will have told, as a workflow builder
does. Every effect declares the typed values it produces (`cards`, `roles`, `teams`, `flag`, `number`), so a new action
needs no extra code: `gather.phoenix` (the Phoenix's seat), `pack.pack`, `pack.centre` (the census), `peek.role` (the card
seen), `scent.team`, `witness.role` and so on. `varsFor(role, step, rules)` lists those of every earlier step of the
script, across actions. `{ var }` stands in place of a target or a named role; `when` tests one (`some`, `has`, `roles`,
`teams`, `is`, `min`/`max`). Values are what the player was told, read from their own journal, never the truth. One that
holds several gives one at random, or with `nearest` the first clockwise from the player; a decision whose variable holds nothing usable is passed over for the next that
applies, and if none is left only that part is drawn at random. `holds` says from the public deck how many cards a
list can hold at a table, so the planner offers no case that cannot arise. Lists of players are of DEALT cards: a copier
that became a Phoenix or a Werewolf is not in them (section 8 of the owner's directions). A plan without variables draws exactly what it always did.

The one thing decided live is a copy: `night.planStep` on a copy step executes at once (see "Copiers" above), from the
stream `night:copy:<seat>`, and its look is exempt from night noise.

## Secrecy

The game lives in one document (`rooms.game`). `convex/rooms.ts` `view` (the app) and `convex/agent.ts` `view` (MCP)
are the only readers, both behind the presence gate, filtered for the caller: your dealt role, plan, progress and own log entries (with `hidden`
stripped), dawn notices addressed to you (bitten, Heir), proclamations once published (without the forged flag or
real place in the night), public marks after dawn, and your own queued day swap. Other roles, the centre, glamours, forgeries,
the eavesdrop source, the day swap, the full log and who voted for whom are returned only once the phase is `ended`. The night order and each entry's action are public, a player's place within a stack is not (see "What is public"); a deck is always
listed in roster order, never in the engine's own (which during a game is the deal).

**Play-test tables** (`room.create { playtest: true }`, shown to everyone as a badge) let the host fix the next deal
(`setup.fixDeal { seed?, seats?, cards? }`, `setup.clearDeal`), abandon a round (`game.abandon`), and see the deal in
the app view (`game.playtestDeal`, host only; never in the MCP view). Other players learn only that a deal is fixed.
Deals draw seating and cards from independent generators (`secureRng`, or two streams of the seed);
`sim/deal-uniformity.ts` checks uniformity through the real server.

Identity is a Google account, signed in through Better Auth ([auth.md](auth.md)). `convex/identity.ts` resolves the
caller, the dispatcher and the room queries refuse anyone signed out, and a `players` row is bound to its person by
`players.user`. A seat's name is the account's whole display name; nobody chooses or changes one, and only an identical name at the same table gets a number. The `token` argument of `commands:run` and the room queries is the
development bypass's identity, accepted by a local backend only (auth.md, "Development without Google"). Saved presets belong to that person
through one function (`ownerKey`, see "Presets").

## Commands

`shared/commands.ts` declares every operation: id, title, a description for a model, a tooltip for a person, keywords,
group, a zod parameter schema, the phases it applies in, who may call it, whether it needs confirming, and an optional
`available(ctx, args)` check.

```
                         shared/commands.ts
                                 │
        ┌──────────────┬─────────┴────────┬──────────────────┐
        ▼              ▼                  ▼                  ▼
 convex `run`     command palette    CommandButton      toolDefinitions()
 (the only        (lists, dims,      (enabled iff       (MCP tools)
  mutation)        explains)          available)
```

- **Server.** `commands:run({ id, code, args })` refuses a caller who is not signed in, validates `args` with the registry's schema, builds the
  `CommandContext` from the room, checks `availability`, then calls the handler. Nothing else mutates the game except
  the two timers.
- **Palette.** Lists the registry, hides what can never apply to this viewer, dims what cannot run now and says why.
  `src/palette/pages.ts` describes how a person supplies each command's arguments.
- **Buttons.** `<CommandButton id=…>` and `useCommand(id)` use the same `availability`, so a button, its palette row
  and the server cannot disagree.

### MCP

`convex/mcp.ts` serves the registry as MCP tools over streamable HTTP (`POST /mcp`), authenticated by key or OAuth
to a person's ACCOUNT (`convex/mcpAuth.ts`; a person must be signed in to make or approve one), with account
permissions chosen when it is connected. Every room tool takes a `grant` argument: a code for one room, issued to that
connection by the person on the site's grant page (`convex/grants.ts`; docs/auth.md, "Assistants"). The code decides
the room and the seat and carries room permissions (view / play / chat / host). The tool list is static per account
permissions (`toolDefinitions`, `mcpAccess` in `shared/commands.ts`); a tool that cannot run now answers with the reason. Every write goes through `dispatch`. Reads: `room_view { compact?, chatSince? }`
(`convex/agent.ts`: every top-level key always present, seats paired with names, caveats for the deck, the planning countdown and your own night timeline, per-seat `why` after the game), `room_wait { version, until: any|phase|chat|turn, seconds }` (versions
are named parts that do not tick on the clock; `versionKey` in `shared/commands.ts`), `rules_read`
(rules text with the resolution order, this table's rule settings and its night order). The night order in force is in
`room_view.table.nightOrder` and `rules_read.thisTable.nightOrder`: every entry's action id, name, description, kind (group, stack, one copy of a stack), whether it changes the game,
and the cards of the deck that perform it, whether the host changed it, and its warnings.

## Layout

```
┌ header: brand · room · [Search or do…  Ctrl K][☰] ───────────────────────────┐
├ night track (same for everyone) ───────────────────────────┬ side panel ──────┤
│                                                           │ setup / role and │
│   the table: seats on an ellipse, you at the bottom,      │ plan / journal / │
│   centre cards in the middle                              │ results and log  │
│                                                           │ (can be hidden)  │
├ assistant dock: collapsed bar, opens to an adjustable height ────────────────┤
└──────────────────────────────────────────────────────────────────────────────┘
```

- **Assistant.** `AssistantDock` in `Shell.tsx` is the panel: toggled by `ui.toggleAssistant` (`A`), resized by
  dragging its top edge, height remembered per browser. It is a placeholder until the assistant exists.
- **Video.** Each seat's `.seat-media` is a 4:3 box sized from the table's dimensions and the player count.
  `SeatVideo` puts the player's camera inside it over the avatar; the card thumbnail, notes and name bar are overlays
  and stay. Hovering a seat, or its player speaking (`is-talking`), enlarges it. The call's controls (`MediaBar`: join,
  microphone, camera, devices, leave) sit over the table's top-left corner, in a row of their own on a phone. Bots and
  players who have not joined the call keep their avatars. Hiding the side panel gives the table the full width.

### The app's side of the gate (src/app/store.tsx)

The app treats every failure as one thing: *no answer by the deadline*.

- **Heartbeat.** `presence.heartbeat` every `view.presence.heartbeatMs`, one at a time. Its answer is the server's
  clock; a quick round trip sets the page's offset to it, which stamps every command's `sentAt`. The connection state comes from
  this alone: a heartbeat with no answer within 8 s, or refused, counts as trouble; a refusal is held until that same
  8 s deadline, so it can never arrive sooner than silence would. After a 2 s grace the page shows "Reconnecting…".
  While reconnecting it probes every second (a refusal then settles at once) and clears on the first answer.
- **The view.** Read with `useQueries`, so a refused view is a value, not a crash; the last view received stays on
  screen in both cases, and presence is computed against the server time of that last view (nobody seems to change).
- **Commands.** Refused locally while reconnecting, with the same words for every cause. A command that gets no answer
  in 10 s, or is refused as unreachable (held to the same 10 s), reports "Not sent", and the Convex client is replaced,
  so nothing the page reported as not sent can be delivered on reconnecting. Typed text stays in the box.
- **Quiet.** The Convex client runs with `logger: false` and no unsaved-changes prompt; the error text never reaches
  the screen. The only remaining difference is outside the page's reach: during a real drop the browser itself logs
  WebSocket failures in its developer tools.
- **Presence on seats.** Each seat tile shows the server's liveness recomputed against the clock: a lost connection
  dims the tile, frozen picture included, and says "Offline", the same for every cause. The clock runs at most one
  heartbeat past the last view received, so this page's own silence never makes the other seats look gone.
- **The call** (src/app/mediaSession.ts) follows the same rule: its own disconnection changes nothing on screen but
  that pictures stop; it rejoins silently once the heartbeat is answered, asking the dispatcher for a fresh token.

## The app

`src/` is drawn from the data: teams, night actions, steps, effects, rule settings and the registry.
Nothing names a card id, so a new or changed card renders without UI changes; an unknown log event still reads as text.

- **Lobby** (`Setup.tsx`): presets first (`Presets.tsx`: which preset the setup came from and whether it was modified
  since, a list to load from with the built-in ones apart from "My presets", "Save current as…", and a dialog to
  rename, duplicate, delete, share as text and import), then the deck by team with search, the table rules (one `setup.setRule` per control), timers, and at a
  play-test table the host's fixed-deal editor (seating, cards per seat, deal and night seeds). Copying a preset's
  text uses the clipboard and, where the page may not (an embedded frame), selects the text for a manual copy.
- **Roles in play** (`RolesInPlay.tsx`, dialog kind `inplay`, command `ui.showInPlay`, key D): during a game, a rail
  under the table lists the deck by team with counts (`shared/roster.ts`: the deck as a multiset, in roster order,
  never the deal's); it folds to one line (remembered) and is that line on a phone. The full list is `DeckByTeam.tsx`,
  the section and row the lobby's deck builder is also made of. Assistants read the same from `room_view`
  (`table.deck` with `copies`, `table.deckByTeam`). Design: [design/roles-in-play.md](design/roles-in-play.md).
- **Night order panel** (`NightOrder.tsx`, dialog kind `advanced`, command `ui.showAdvanced`): closed by
  default and opened on purpose, from the setup's own "Night order" section or the palette. The deck's entries with their performers' cards (the role-card art) and
  descriptions, a stack as one entry "×n" that the host can unpack into single copies and re-stack, reordered by
  dragging a handle, by arrow keys on it, or by its earlier and later buttons, with warnings on the rows they concern
  and a reset; read-only for everyone but the host. The setup's section says "The default order" or "Custom night order".
- **Night** (`PlanBuilder.tsx`, `CentreStage.tsx`, `TurnTrack` in `Table.tsx`): the planning countdown, the order the
  night will resolve in, and "I am ready". One click writes an unconditional rule; what an earlier step will have told is a tile like any other ("The Phoenix").
  More unfolds only when asked for: the role to name once a card is chosen; what to do if there is none or several, once
  such a tile is chosen and if the deck allows it; what "At random" leaves out, once it is chosen; and conditions behind
  "Depends on what I see / learn". Finished rules fold to one line. A copier chooses what to copy first (it happens at once), then
  the copied card's steps appear with the same editor (`as`). A step without a rule says it will be decided at random.
- **Day and vote** (`SidePanel.tsx`, `CentreStage.tsx`): private notices (copy, bite, Heir), the ready toggle, the
  ballot on the table, once-per-game powers (seals, forged seals, the cut, the day swap), what you know (the personal
  night timeline: your events at the entries where they happened, and on request the whole night), and warnings
  derived from the deck (forgeable seals and proclamations, distortion, twins, copiers, movers, the cut).
- **Result** (`Result.tsx`): the verdict, the resolution in the engine's order, what is revealed now (cuts, forged
  seals and proclamations), each seat's dealt / became / held and why, random votes, and the night log with what each
  distorted look showed beside the truth. Which physical card a seat holds is replayed from the log's moves.
- **Result, on the table** (`ResultSeat.tsx`, `Verdict` in `CentreStage.tsx`, `src/app/ending.ts`): at the end every
  seat of the ring becomes a result tile that says, without the side panel, what the player ENDED as and whether they
  won: a WON or LOST band (YOU WON / YOU LOST on your own seat, which also gets a second ring), the card of the final
  character (the held card as every rule reads it: a copier's card shows what it copied, with the copier's own card
  as a small badge on its corner; a bitten player's card carries the Werewolf letter), the name, the final role and
  team in words ("Whisperer", "Werewolf team"), "dealt Echo" when the deal was something else, and tags for
  eliminated, bitten, a random vote and the votes against. The tile is tinted and bordered in the final team's
  colour; winners share a gold band and ring, losers are greyed. `seatEnding` reads all of it from the engine's
  result (`outcome.teams`, `outcome.winners`, `adopted`, `inst`, `bitten`, `marks`); nothing is decided in the UI. A
  tile shows the seat's EFFECTIVE team, the side whose result decided its own: the engine's team for everyone except
  a loner whose card wins with another seat (the Oxpecker, `win: "markWins"`), which takes the effective team of the
  seat its card is bonded to (tint, border, the card's letter, "Werewolf team" with "bonded to Pejman" beneath; the
  side panel's row says "Oxpecker · with the Werewolf team (bonded to Pejman)"). A loner with a condition of its own
  (the Cuckoo) stays "Loner" and names it ("egged Di: wins if Di is eliminated"). Whenever the card that decided a
  seat's game is not the one it was dealt, the dealt card is the small badge on the main card's corner. The
  middle keeps the verdict (with "You won" / "You lost" as its loudest line), sized to the room it has, the reason
  and the centre cards; the vote arrows end at the tiles' edges. Where a ring tile would be narrower than 184 px (a
  phone, a narrow window with many seats) the same tiles are laid out as a grid under the verdict (`ResultBoard`):
  you first, then the other winners, then the rest, each naming who it voted for.

## Known limits

- Countdowns use each browser's clock against server timestamps; a badly wrong clock shows a wrong countdown (the
  server's schedule is unaffected).
- A player who leaves mid-game keeps their seat; their moves and vote become the forced random ones.
- Colours: forest green `#1f5d3b` and royal purple `#5b2c91` were chosen to fit the brief; swap the two variables at
  the top of `src/styles.css` for the exact brand values.
