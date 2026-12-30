# Centaur Werewolf: rules reference

This file is generated (`npx tsx sim/make-rules-reference.ts`) from the engine's own data; a test fails if it is stale.
It states the game exactly as built. Design history: docs/design/synthesis.md and docs/design/owner-directions.md.

## 1. Setup

- 3 to 12 players. The deck holds one card per player plus 3 to 6 centre cards (a room setting, default 3). Any card may
  appear up to 12 times. Each player is dealt one card face down; the rest lie face down in the centre.
- **Required cards** (the room setting `mustDeal`, set by `setup.setMustDeal { team, roles }`, shown to everyone): for
  each team the host may name roles of which at least one card must be dealt to a player. The deck is reshuffled until
  every such set is met, so every deal that qualifies is equally likely. A team with no set (the default) requires
  nothing: all its cards may lie in the centre. A named role that is not in the deck is ignored.
- Seating is a random circle (seat 0 to n-1, clockwise). Every game records its shuffle seed (shown after the game).
- A **play-test table** (chosen at creation, shown to everyone) lets the host fix the seed, the seating or the exact
  deal, and see the deal. Ordinary tables cannot.

## 2. Phases and timers

| Phase | What happens | Ends |
| --- | --- | --- |
| Night: planning | Everyone reads their card and writes the rules for their night action(s): one rule per step, conditional where a step may depend on a card seen at an earlier step. A copier makes its copy now (see section 8). Nobody sees who is ready. Nothing is decided live. | The planning timer (10-600 s, default 60), or every seated human ready |
| Night: resolution | The whole night resolves at once, in the table's night order (section 8), from everyone's rules, **whether or not anyone holds a card that performs an action**. Each player acts by the card they were DEALT (a copier: also by the card it copied). A step left without a rule gets a uniformly random legal decision (declining an optional step is one of the equally likely choices). There are no turns and no per-role timers: the night's length does not depend on the number of roles. Afterwards each player sees a personal timeline: the public sequence of the night's entries with their own events placed in it. | Immediately |
| Dawn | Proclamations are published (in random order under the dawn rule); a public mark nobody made (an unheld Cuckoo's egg) is laid on a random seat; if the deck's Phoenix is held by no player, every held Heir card becomes a Phoenix; bitten players and Heirs so turned are told privately. | Immediately |
| Discussion | Chat. Players mark themselves ready. A Hush may cut; a Day Mare may compare two players; a Moon-Thief may queue its swap (only under the day-swap rule, off by default). No voting. | Its timer (30-1800 s, default 300), the host, or every seated human ready |
| Vote | Each seated player votes for one other player and may change it. Votes are secret until the end; only "has voted" is public. Chat closed unless the rule opens it. | Its timer (5-120 s, default 20) or every seated human has voted |
| Count | Missing votes are cast uniformly at random (marked "did not vote in time"). The Moon-Thief's swap happens (day-swap rule only). Then the resolution order below. | |

## 3. Table rule settings

| Rule | Title | Default | Values | Meaning (at the default) |
| --- | --- | --- | --- | --- |
| `bloodPrice` | Blood Price | true | on / off | The Centaurs win only if more Werewolves than Centaurs are eliminated: a tie that takes down a Centaur along with a Werewolf is a loss for the Centaurs. |
| `census` | Den Census | "all" | all / three / allButOne / off | Every card of the pack (Werewolves and the cards that wake with them) learns which roles were dealt to the centre: the roles, not their positions. |
| `dawnProclamations` | Proclamations at dawn | true | on / off | Every proclamation (the Herald's, and a Forger's) is published together at dawn, in random order, each marked "Herald's turn" and true at that moment of the night. |
| `biteNamesBiter` | The bitten know the Biter | true | on / off | A bitten player is told which seat bit them. |
| `eavesdropGhost` | Eavesdropper's own result | true | on / off | If nobody was dealt the role the Eavesdropper names, it secretly gets a real result of its own as if it held that role (looks only, never moves), and is not told which case happened. |
| `kindlerDeathVoids` | A Kindler's fall voids the day | false | on / off | With a Werewolf team at the table, eliminating a Kindler while a Phoenix is held is, like any elimination without a Werewolf, a Werewolf-team win. |
| `lureSparesPhoenix` | The Lure spares the Phoenix | false | on / off | The Lure may dress any card, the Phoenix included. |
| `lureAfterEmber` | The Lure follows the ember | false | on / off | The Lure dresses in the night order's usual place and is told nothing of the ember's swap. |
| `bloodPriceCondemned` | Blood Price counts the condemned | false | on / off | Every eliminated Centaur-team player counts against the Centaurs under the Blood Price, whoever voted for them. |
| `packCovers` | Pack covers | false | on / off | The pack gets no cover roles: each pack member chooses its own claim. |
| `daySwap` | Moon-Thief's day swap | false | on / off | The Moon-Thief has no day swap: it is a Werewolf of the pack and nothing more. (Off by default: a swap after the talking makes the talking irrelevant.) |
| `thiefMinPlayers` | Moon-Thief table size | 7 | 3 to 12 | With the day swap on, the Moon-Thief may be in the deck only with 7 or more players. |
| `eliminationVotes` | Votes to eliminate | 2 | 2 to 4 | The player or players with the most votes are eliminated, if that is at least 2 votes; otherwise nobody is. |
| `chatDuringVote` | Chat during the vote | false | on / off | Chat closes when the vote phase begins. |
| `cutSeconds` | Hush cut length | 60 | 15 to 180 | A Hush's cut lasts 60 seconds. |
| `cutDuringVote` | Hush during the vote | false | on / off | A Hush may cut only during discussion, and a cut ends when the vote phase begins. |
| `phoenixKnowsKindlers` | Phoenix knows its kin | false | on / off | The Phoenix does not know who the Kindlers are; the Kindlers know where the Phoenix was dealt. |
| `burningDeniesWolves` | A burning denies the wolves | true | on / off | When a Phoenix holder is eliminated (a burning), the Werewolf team cannot win, and the Centaurs win only if a Werewolf was eliminated too (with Blood Price deciding ties as usual). |
| `pyreFallback` | When no Phoenix is held | "kindler" | kindler / none | If no player holds a Phoenix card at the count, the Pyre wins if any player holding a Kindler card is eliminated (that counts as a burning). In a Kindler hunt it is the reverse: the Pyre wins if no Kindler falls. |
| `kindlerHunt` | The Kindler hunt | true | on / off | The Centaurs hunt Werewolves first. If nobody is on the Werewolf team, they hunt Kindlers: they win if a Kindler falls and no Phoenix burns (the Blood Price still applies). Facing a Phoenix with no Kindlers, they win if it does not burn; facing Kindlers with no Phoenix, the Pyre wins if none of them falls. Nobody is told which hunt is on. |
| `nightNoise` | Night noise | 0 | 0 to 100 | No noise: a night look reports the card as that viewer sees it (distortion cards aside). |
| `revealInstance` | Reveal the order within a stack | false | on / off | When several cards share an action that changes the game, their players are shown only that they acted with that entry of the night, not in which place: nobody can say which copy they were. |
| `mixedCentre` | One of each in the centre | false | on / off | The centre may be dealt any cards. |

## 4. Information, looks and movement

- **A look shows a card as it is at that moment**, as seen by that viewer. Later moves may change what is there.
- **Cards move**: swaps, rotations and the Moon-Thief's day swap move cards between seats and the centre. A moved card
  carries its team, its win rule and anything bound to it (an egg, a bond, a distortion token). Nobody is told their
  card moved (the Sentry may detect *that* a nearby card moved; nothing detects direction or destination).
- **You act by the card you were DEALT; you win by the card you HOLD at the count** (unless bitten: a bitten player plays for the Werewolf team; a copier's card counts as what it copied).
- **Card instances**: every physical card is distinct even when several copies of a role exist; marks bind to the
  physical card.
- **What a look shows**, in order: a passing twin shows its original; then the latest card distortion (Glamour: a chosen
  role; Will-o'-Wisp: one random wrong role); then, for a look at a centre card, the viewer's veil (Mistweaver: a chosen
  role; Fogbank: a random wrong role at each look). **Werewolf-team looks and the Herder's count always see the truth.**
  Team-only looks show the team of the role seen. Proclamations publish what their maker saw. Conditional plans branch
  on what the actor saw. Distortions last until dawn.
- **Night noise** (rule `nightNoise`, 0 to 100, default 0): about that percentage of night looks at a card show a
  random card from the deck instead. When noise triggers, one card is drawn uniformly from every card of the deck in
  play (dealt and centre; a role with several copies weighs more) and the viewer is told that card's role, or for a
  team-only look its team. Nothing is excluded: the draw may be the true card, or what the look would have shown anyway,
  so the share of wrong looks is slightly under the setting. Each card of each look is a separate draw from the game's
  random source (a seeded scenario replays exactly; at 0 nothing is drawn). It strikes every viewer, the Werewolf team
  included, and the viewer is never told. **Card views only, except a copied card**: a copier's look at the card it
  copies (Gleaner, Echo: any `adopt` step) is never noisy and draws nothing, because the copier then plays that
  card's action. There is no other exemption: a look at a card just taken (Poacher, Cutpurse, Drifter) and the Biter's
  look are noisy. No other information is ever noisy (counts, the census, seat knowledge, movement notices,
  proclamations, overheard copies, dawn notices). Only what is TOLD changes: the journal, a conditional plan's branch
  and a Notary's sealed report use what the player was told, while every action operates on the real card (a bite, a
  count, a win), so an outcome can contradict a look. The results mark every look that noise changed: told X, was Y.
- **The evidence amendment**: the game never publishes a pure, easy confirmation. Everything it vouches for in public is
  indirect (a pair, a relation), ambiguous, and fakeable: a defector card in the deck can produce the identical artefact,
  and the deck rules guarantee one is in the deck (it may lie in the centre). Private looks are unaffected.
- **Proclamations** (Herald, Pale Herald) say "at least one of these two centre cards is a <role>", published at dawn,
  anonymous. A deck with a proclamation must hold a Forger, whose forged proclamations are identical (any two centre
  cards, any role in the deck). Only the results tell them apart.
- **Seals**: a sealed chat message is signed by a ROLE only ("Sealed: the Signet"), never by a player: no name, seat,
  avatar or assistant marker until the game ends (the poster sees it is theirs). Real and forged seals are identical;
  a deck with a sealing card (Signet, Notary) must hold a seal forger (Counterfeiter, False Witness). A Notary's report is
  indirect: "at least one of <A>'s and <B>'s cards was a <role>".
- **Presence**: a player shows offline after 16 s without a heartbeat. A Hush's cut makes its victim's connection fail for
  the cut length; others see exactly what a real drop looks like. Nothing a cut player sends goes through; a vote they
  could not cast becomes random. Only the results reveal cuts.

## 5. How a game is decided (in this order)

1. **Swap.** The Moon-Thief's queued swap, only if the day-swap rule is on (off by default).
2. **Tally.** Each vote weighs by the voter's HELD card (Chiron and Heavy Hand: 2). Every seat tied on the most votes is
   eliminated, if that is at least the "Votes to eliminate" rule (default 2). Otherwise nobody is.
   The Bellwether: if several seats tie on the most votes and whoever HOLDS the Bellwether voted for one of them, only
   that seat is eliminated. Then protections and immunity apply.
3. **Teams.** A bitten seat is on the Werewolf team; everyone else is on the team of the card they hold (a copier's
   card: the team of what it copied).
4. **Main result** (Centaurs v. Werewolves).
   - (a) If an eliminated player holds a decoy (Stalking Horse), the Werewolf team wins.
   - (b) Else, if nobody is on the Werewolf team at all (no Werewolf-team card held, nobody bitten):
     - **The Kindler hunt** (rule on by default), if any Pyre card is held. The Centaurs hunt Werewolves first; with none
       to face, they hunt Kindlers (K = Kindlers eliminated: Pyre cards that are not a Phoenix). They win if K ≥ 1
       (with Blood Price, K > C) and no Phoenix burns; if a Phoenix burns, only the Pyre wins. No Kindler held: they win
       if the Phoenix does not burn. No Phoenix held: a Kindler's elimination is no burning, and the Pyre wins if K = 0
       (unless "When no Phoenix is held" says the Pyre cannot win). Otherwise no team wins. Nobody is told that there
       is no Werewolf team.
     - With no Pyre card held, or the rule off: Centaurs win if nobody is eliminated; otherwise no main team wins.
   - (c) Else, with Blood Price: Centaurs win only if W > C (W = Werewolves eliminated, C = Centaur-team players
     eliminated). Without it: Centaurs win if W ≥ 1. Otherwise the Werewolf team wins (nobody eliminated included).
   - **No Werewolf held.** If no player holds a Werewolf card at the count (after a Whelp's turn at dawn) but someone is
     on the Werewolf team, every Werewolf-team player (a wolf ally's holder, a bitten player) counts as a Werewolf in W.
   - Every member of the winning team wins, alive or dead. Pyre and loner cards count in neither W nor C; while a
     Werewolf is held, neither do bitten players and Werewolf-team cards that are not Werewolves (eliminating one then
     never wins for the Centaurs).
   - **Wolf allies** are on the Werewolf team but are NOT Werewolves: Whisperer, Forger, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Fogbank, Poacher, Counterfeiter, Hush, Moonsage, Pale Herald, Stray Herder, Horse Thief, Stray Outrider, Grey Herder, Blinkered Sage.
     Under the Blood Price an ally's elimination counts for neither side (not in W, not in C). The shadow twins that
     ARE Werewolves count in W like any Werewolf: Dun Foal, Dusk Rustler, Hollow Sage.
   - With "Blood Price counts the condemned", C leaves out a Centaur-team player whom only Werewolf-team players voted for.
   - The result screen's "Eliminated" section lists each eliminated seat with how it counted (`outcome.counted`).
5. **The burning.** If a player holding a Phoenix card is eliminated (a Phoenix: the card, a copy of it, or an Heir's
   card turned at dawn), every player holding a Pyre card wins, alive or dead. If no player holds a Phoenix at the
   count, by default a Pyre card's holder being eliminated counts as the burning (rule "When no Phoenix is held"; never in a Kindler hunt). With
   "A burning denies the wolves" (default on), a burning removes any Werewolf-team win (the Stalking Horse's too), and
   the Centaurs keep their win only if it came from (c).
6. **Loners.** The Cuckoo holder wins if its card's egged seat is eliminated and they are not; then the Oxpecker holder
   wins if its card's bonded seat is a winner.

**Count as Werewolves:** Werewolf, Glamour, Moon-Thief, Tracker, Eavesdropper, Biter, Dun Foal, Dusk Rustler, Hollow Sage, Mirage, Sire, Keen-Eye, Sleeper, Pale Foal.
**Werewolf team but not Werewolves:** Stalking Horse, Whisperer, Forger, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Fogbank, Poacher, Counterfeiter, Hush, Moonsage, Pale Herald, Stray Herder, Horse Thief, Stray Outrider, Grey Herder, Blinkered Sage.

## 6. Calibration: abilities act on beliefs, not on the result

The owner's principle (docs/design/owner-directions.md, section 11): an ability may change what is true at night or what
can credibly be said, but nothing should rewrite who holds what after the table has made up its mind. Applied:
- **Ember-Carrier**: a mandatory blind swap of two other players' cards at NIGHT (in the brood's turn), not a vote-lock
  move. It can carry the Phoenix to someone who does not know, but the table talks after it, and the Sentry may notice.
- **Moon-Thief**: its vote-lock swap is kept but OFF by default (rule "Moon-Thief's day swap").
- **Heavy Hand**: its vote counts double whoever it goes to (like Chiron), so a misplaced vote costs the Pyre too; it is
  no longer a free weight that only ever helps the burning.
- **Heir**: kept; it acts at dawn, before the talk, and its holder must still persuade the table.
- **Stacking**: several Pyre supporters of one kind are allowed; each acts at night or through talk.

## 7. Scenario replay (play-test tables)

To replay one scenario many times with only the day varying:
1. Create the room with `room.create { playtest: true }` (everyone sees the play-test badge).
2. As host (host grant only), fix the deal and every random draw: `setup.fixDeal { seats: [player ids, seat 0 first],
   cards: [seat 0, …, then centre card 1, …], nightSeed: n }`. The night seed drives every random draw of the night and
   the count (random information, random distortions, night noise, forced moves, the unheld egg, random votes), each moment from its
   own seeded stream, so identical decisions give identical results. If only `seed` is given, the night seed is
   derived from it, so `seed` alone already fixes the whole scenario.
3. Queue every seat's night decisions up front with each seat's own key (`night.planStep`, with `as` for copiers),
   during planning. The planning time may be as short as 1 second at a play-test table (`setup.setTimer`).
4. After the count, `result.scenario.fingerprint` (MCP) or `game.final.fingerprint` (app) is a canonical hash of the
   deal, the night seed, the rules, the night order (when it is not the default), every night event (with what random draws produced) and the order the dawn
   proclamations were published in; runs with equal fingerprints differed only in the day.

## 8. Night actions and the night order

What happens at night is a set of **night actions**, entities of their own (`shared/nightActions.ts`). A card
references the actions it performs. Granularity: an action is everything a card does at one point of the night,
however many steps that takes; it is never split. A card has a second action only where part of its night is a
different thing in time: a **group action** it takes part in, plus its own.

- **Group action**: one entry performed together by every card that references it, whatever its role: "The pack
  wakes" (every pack card), "The allies learn the Werewolves" (every wolf ally outside the pack, except the Poacher,
  who trades its card away) and "The brood gathers" (every Kindler kind). It is one thing, not a stack.
- **Stack**: when the deck holds several copies of a role (two Sages), their
  copies are one entry by default, moving as a unit. The host may **unpack** it into one entry per copy
  (`"<action>#1"`, `"<action>#2"`, …) and re-stack it. Which card is which copy is fixed at the deal by a random
  draw of its own and is never shown as a number.
- **Read-only or mutating**, derived from the action's effects: a mutating action swaps, rotates, distorts, bites,
  marks, copies or proclaims; anything else only reveals information. The copies of a read-only stack have no order
  at all (each draws its random results from its own stream, so nothing depends on, or shows, an order). The copies of
  a mutating stack act one after another in the order fixed at the deal.

**The default order is derived**, not numbered: each action declares a phase and constraints, and the default is a
stable topological sort of the deck's actions over all of them. Ties go to the earlier phase, then to the action
declared first. The phases, in order:

1. **Copies** (`copy`): Copiers take their role before anything else, live, while everyone plans: the copied card's action then runs right after that card's entry.
2. **Gathering and disguises** (`opening`): Teams recognise each other and every disguise or distortion is cast, so that every later look can meet it.
3. **Looks** (`look`): Cards are read where they were dealt, before anything is stolen or swapped.
4. **Steals and swaps** (`move`): Cards change hands after the looks, so a look reports the deal and a thief can still surprise it.
5. **After the moves** (`aftermath`): Reads that want the table as the movers left it.
6. **Late movers** (`late`): A last move after the others, so that almost nothing can answer it.
7. **Last word** (`last`): Whoever must see or use the night as it finally stands: the watch, the overheard copy, the bite.

The constraints (an order that breaks one marked *warning* still plays, with that consequence; one marked *refused*
cannot be run and is not accepted):

- The copy phase opens the night: it holds every copy action and nothing else. (refused)
- A group wakes before its members act on their own. (warning)
- Disguises and distortions are cast before the looks they are meant to fool. (warning)
- Looks read the cards as dealt, before the steals and swaps. (warning)
- Reads of the table as the movers left it come after the steals and swaps. (warning)
- The late mover moves after the other steals and swaps. (warning)
- The watch comes after every move it could notice. (warning)
- A count of the neighbours' teams comes after every move that could change it. (warning)
- A look at the cards as the night ends comes after every move. (warning)
- An overheard copy comes after everything it could copy. (warning)
- The bite comes after the cards have stopped moving. (warning)
- "Read in the Sage's place" comes after "Read a card". The Apprentice Sage wakes right after the Sage: placed elsewhere, its read no longer stands in for the Sage's, and a claim of either can be told apart by timing. (warning)
- "Forge a proclamation" comes after "Proclaim". The forger sees the proclamations made so far before forging its own. Placed before "Proclaim", it would see none, and could not shape its forgery around the real one. (warning)
- "Count the flanks" comes after "Bite". The count is of the team each neighbour plays for when it wakes: placed before the bite, a neighbour bitten later is not counted. (warning)
- "Read the dew" comes after "Start awake". The Dewreader learns only of what has already happened: placed before another action, it would miss whoever performs it. (warning)
- "Read the dew" comes after "Tend to the seers". The Dewreader learns only of what has already happened: placed before another action, it would miss whoever performs it. (warning)
- "Read the dew" comes after "Hold up a torch". The Dewreader learns only of what has already happened: placed before another action, it would miss whoever performs it. (warning)
- "Count the glances" comes after "Bite". The Show Pony counts only looks already made: placed before another look, it would miss that one. (warning)
- "Count the glances" comes after "Start awake". The Show Pony counts only looks already made: placed before another look, it would miss that one. (warning)
- "Count the glances" comes after "Tend to the seers". The Show Pony counts only looks already made: placed before another look, it would miss that one. (warning)
- "Count the glances" comes after "Hold up a torch". The Show Pony counts only looks already made: placed before another look, it would miss that one. (warning)
- A constraint on an action holds for its mirrors too.

**The copy phase.** Every copy action (any action with the copy effect) belongs to the copy phase, which opens the
night and holds nothing else; within it the copy entries can be reordered. It coincides with planning: a copier's
copy is made the moment the player chooses it, against the table exactly as dealt (nothing has acted, so no disguise
applies and the look is never noisy), and cannot be changed. The player is shown the card and then writes the rules
of that card's action in the time left. A copier that has not chosen when planning ends copies a random legal card,
and the copied action runs on random decisions. Because every copy reads the table as dealt, the results of the copy
phase do not depend on the order within it. A copier that copies another copier's card gets no night action: it is a
member of that card's team and nothing more (no chain). Nobody can observe that a player is copying.

**Where a copied action runs.** A copier that became card X performs X's own action right after the original X
entry (after the last X entry when the stack is unpacked; also when the X card lies in the centre), and X's group
action with the group. Several copiers of the same card act in the order of their copy entries in the copy phase
(within a stack of copiers, in the order fixed at the deal). For a mutating X: the original cards in their order,
then the copiers.

**A table may set its own order** (the host, in the lobby, in the setup's Night order panel:
`setup.setNightOrder`, `setup.moveNightAction`, `setup.unpackNightAction`, `setup.resetNightOrder`). It is the
room setting `nightOrder`, a list of entries. Entries that are unknown or not in the deck are ignored; an action of
the deck that the list leaves out (for instance one added to the deck later) goes just before the first listed entry
whose action follows it in the default order. Reset restores the default with every stack stacked. The order in
force is public (the order of actions, never who performs them), is stated in the rules text every player and
assistant reads, is carried by presets, and is part of the scenario fingerprint when it is not the default.

**What a player learns about their place.** After the night each player's timeline places each of their events at
the entry it occurred with. For an entry that is a stack, nothing says where in the stack they stood, so nobody can
say which copy they were. The table rule `revealInstance` (default off) changes one thing: for a stack of a
MUTATING action that is still one entry, each of its players is shown their place in it. A read-only stack has no
order to show. If the host unpacked a stack, each copy's player sees which of the separate entries was theirs,
whatever the rule says. The results always show the true order.

**Rules written in advance.** A decision is fixed targets, a named role, do, skip, or a **target rule**: "at random
among the legal targets", optionally avoiding the seats the player is told of tonight (`known`: the pack it met, its
fellow Kindlers) and the cards it has already looked at (`seen`). A step may also use anything an
earlier step of the same player told them, in any of their actions, as a target, as the role to name or as a condition:
the Phoenix's seat, the pack, the roles in the centre, a card seen, a team scented. If it turns out to hold nothing, the
next rule that applies is used, and failing that only that part is drawn at random. Steps that only happen in some cases (the lone wolf's scent, the Phoenix's kin) are
decided by the game when the action resolves. What each action needs:

| Action | Steps | Conditions and target rules it uses |
| --- | --- | --- |
| Glean a role (`glean`) | Take a role from the centre | fixed targets or a target rule; made live during planning |
| Echo a role (`echo`) | Take a role from a player | fixed targets or a target rule; made live during planning |
| The brood gathers (`brood`) | The brood gathers | nothing to decide |
| Know your kin (`kin`) | Know your kin | nothing to decide |
| Dress a card for the pyre (`lure`) | Follow the ember; Dress a card for the pyre | fixed targets or a target rule; a named role; happens only under a table rule |
| Brand a card (`brand`) | Brand a card as a Werewolf | fixed targets or a target rule |
| Stoke the fire (`stoke`) | Give a player the centre's Phoenix | fixed targets or a target rule |
| Carry the ember (`carry`) | Carry the ember | fixed targets or a target rule |
| The pack wakes (`pack`) | Meet the pack | nothing to decide |
| The allies learn the Werewolves (`allies`) | Learn the Werewolves | nothing to decide |
| The yokemates meet (`yoke`) | Meet your yokemates | nothing to decide |
| The lone wolf's scent (`scent`) | Alone: scent a player | fixed targets or a target rule; do or decline; happens only for a lone pack card (decided by the game) |
| The lone wolf's scent (Pale Foal) (`scent-palefoal`) | Alone: scent a player | fixed targets or a target rule; do or decline; happens only for a lone pack card (decided by the game) |
| The lone wolf's scent (Stalking Horse) (`scent-stalkinghorse`) | Alone: scent a player | fixed targets or a target rule; do or decline; happens only for a lone pack card (decided by the game) |
| Cast a glamour (`glamour`) | Cast a glamour | fixed targets or a target rule; a named role |
| Lead a look astray (`wisp`) | Lead a look astray | fixed targets or a target rule |
| Pick up a trail (`track`) | Pick up a trail | nothing to decide |
| Veil a player's eyes (`veil`) | Veil a player's eyes | fixed targets or a target rule; a named role |
| Fog a player's eyes (`fog`) | Fog a player's eyes | fixed targets or a target rule |
| Cast a mirage (`mirage`) | Cast a mirage | fixed targets or a target rule; a named role |
| Sire a Werewolf (`sire`) | Alone: scent a player; Give a player the centre's Werewolf card | fixed targets or a target rule; do or decline; happens only for a lone pack card (decided by the game) |
| Lay the egg (`egg`) | Look at a player's card; Lay your egg on a player | fixed targets or a target rule; may branch on the card seen at its earlier step |
| Read a card (`read`) | Read a player's card | fixed targets or a target rule |
| Read a card (Moonsage) (`read-moonsage`) | Read a player's card | fixed targets or a target rule |
| Read a card (Hollow Sage) (`read-hollowsage`) | Read a player's card | fixed targets or a target rule |
| Pry into a card (`pry`) | Alone: scent a player; Look at a player's card? | fixed targets or a target rule; do or decline; happens only for a lone pack card (decided by the game) |
| Read the stars (`stargaze`) | Look at a player's card; Or look at two centre cards | fixed targets or a target rule; do or decline; may branch on the card seen at its earlier step |
| Read in the Sage's place (`apprentice`) | Learn whether a Sage was dealt; Read a player's card | fixed targets or a target rule |
| Look for a side (`turn`) | Look at a player's card; Look at a second card? | fixed targets or a target rule; do or decline; may branch on the card seen at its earlier step |
| Weigh two players (`compare`) | Compare two players' teams | fixed targets or a target rule |
| Read two cards (`attest`) | Read two players' cards | fixed targets or a target rule |
| Look at the centre (`glance`) | Look at a centre card | fixed targets or a target rule |
| Look at the centre (Dun Foal) (`glance-duncentaur`) | Look at a centre card | fixed targets or a target rule |
| Look at the centre (Firefly) (`glance-firefly`) | Look at a centre card | fixed targets or a target rule |
| Look at the centre (Gadfly) (`glance-gadfly`) | Look at a centre card | fixed targets or a target rule |
| Proclaim (`proclaim`) | Proclaim two centre cards | fixed targets or a target rule |
| Proclaim (Pale Herald) (`proclaim-paleherald`) | Proclaim two centre cards | fixed targets or a target rule |
| Forge a proclamation (`forge`) | See the Herald's proclamation; Forge a proclamation | fixed targets or a target rule; a named role |
| Poach a card (`poach`) | Swap with a player | fixed targets or a target rule |
| Peek and trade (`rustle`) | Peek at a player's card; Trade cards with them? | fixed targets or a target rule; do or decline; may branch on the card seen at its earlier step |
| Peek and trade (Dusk Rustler) (`rustle-duskrustler`) | Peek at a player's card; Trade cards with them? | fixed targets or a target rule; do or decline; may branch on the card seen at its earlier step |
| Cut a purse (`steal`) | Swap with a player? | fixed targets or a target rule; do or decline |
| Pick a pocket (`lift`) | Swap blind with a player | fixed targets or a target rule |
| Jostle a neighbour (`jostle`) | Swap blind with a neighbour | fixed targets or a target rule |
| Drift to the centre (`drift`) | Swap with a centre card | fixed targets or a target rule |
| Wander off (`wander`) | Swap blind with a centre card | fixed targets or a target rule |
| Shoe a horse (`shoe`) | Peek at a centre card; Give that card to… | fixed targets or a target rule; do or decline; may branch on the card seen at its earlier step |
| Stable a horse (`stable`) | Peek at a centre card?; Give that card to… | fixed targets or a target rule; do or decline; may branch on the card seen at its earlier step |
| Wrangle two cards (`wrangle`) | Swap two players' cards, blind? | fixed targets or a target rule; do or decline |
| Wrangle two cards (Horse Thief) (`wrangle-horsethief`) | Swap two players' cards, blind? | fixed targets or a target rule; do or decline |
| Bolt through the herd (`bolt`) | Swap any two players' cards, blind | fixed targets or a target rule; do or decline |
| Make a match (`matchmake`) | Look at a player's card; Swap it with another player's card? | fixed targets or a target rule; do or decline; may branch on the card seen at its earlier step |
| Stampede (`stampede`) | Stampede three cards | fixed targets or a target rule |
| Stampede (Drover) (`stampede-drover`) | Stampede three cards | fixed targets or a target rule |
| Count the strays (`count`) | Count the strays | nothing to decide |
| Count the strays (Stray Herder) (`count-strayherder`) | Count the strays | nothing to decide |
| Count the strays (Grey Herder) (`count-greyherder`) | Count the strays | nothing to decide |
| Keep the den (`den`) | Keep the den | nothing to decide |
| Bond to a player (`bond`) | Bond to a player | fixed targets or a target rule |
| Arrive late (`lateswap`) | Swap blind with a player | fixed targets or a target rule |
| Check the watch (`watch`) | Check the watch | nothing to decide |
| Count what moved (`picket`) | Count what moved | nothing to decide |
| Overhear a role (`listen`) | Name a role to overhear | a named role |
| Bite (`bite`) | Look at a player's true card; Bite them? | fixed targets or a target rule; do or decline; may branch on the card seen at its earlier step |
| Count the flanks (`flank`) | Count the Werewolf team beside you | nothing to decide |
| Count the flanks (Stray Outrider) (`flank-strayoutrider`) | Count the Werewolf team beside you | nothing to decide |
| Start awake (`wake`) | Look at your own card | nothing to decide |
| Tend to the seers (`tend`) | Look at the seers' cards | nothing to decide |
| Hold up a torch (`unmask`) | Look at a player's card? | fixed targets or a target rule; do or decline |
| Read the dew (`dew`) | Read the dew | nothing to decide |
| Count the glances (`preen`) | Count the glances | nothing to decide |

Every existing action can be written as rules in advance, with nothing lost against a night played live: whatever a
player learns before a decision, the decision can depend on (shared/nightVars.ts).

How the special cases map onto actions:
- **Copiers** (Gleaner, Echo): above.
- **Shadow twins** do what their original does, so they can describe it truthfully. Like every role, each has an entry of
  its own, by default right after its original's; the host may move either.
- **A bitten player** changes team at dawn, not during the night: they perform the actions of the card they were dealt,
  whatever the order. The bite itself is the last step of the action "Bite".
- **Conditional actions** (the lone wolf's scent, the Phoenix's "Know your kin") keep their entry whenever a card that
  performs them is in the deck; whether a step happens is decided for each performer as the action resolves.

### The default order for the full roster

| # | Entry (`id`) | Phase | Kind | Performed by | What happens |
| --- | --- | --- | --- | --- | --- |
| 1 | Glean a role (`glean`) | Copies | copy | Gleaner | Looks at one centre card and becomes a copy of it for the rest of the game. |
| 2 | Echo a role (`echo`) | Copies | copy | Echo | Looks at another player's card and becomes a copy of it for the rest of the game. |
| 3 | The brood gathers (`brood`) | Gathering and disguises | group | Kindler, Lure, False Witness, Ember-Carrier, Heavy Hand, Heir, Brander, Stoker | The Pyre's Kindlers wake together: each learns where the Phoenix was dealt and who the other Kindlers are. *Automatic.* |
| 4 | Know your kin (`kin`) | Gathering and disguises | read-only | Phoenix | Only under the "Phoenix knows its kin" rule: the Phoenix learns the Kindlers' seats. *Automatic.* *Conditional.* |
| 5 | Dress a card for the pyre (`lure`) | Gathering and disguises | mutating | Lure | Makes one card show a chosen role to every look until dawn. *Conditional.* |
| 6 | Brand a card (`brand`) | Gathering and disguises | mutating | Brander | Makes one card look like a Werewolf until dawn. |
| 7 | Stoke the fire (`stoke`) | Gathering and disguises | mutating | Stoker | Must swap another player's card with a Phoenix from the centre, if one lies there. That player is not told. |
| 8 | Carry the ember (`carry`) | Gathering and disguises | mutating | Ember-Carrier | Must blindly swap two other players' cards. |
| 9 | The pack wakes (`pack`) | Gathering and disguises | group | Werewolf, Stalking Horse, Glamour, Moon-Thief, Tracker, Eavesdropper, Biter, Mirage, Grey Herder, Sire, Keen-Eye, Pale Foal | Every card of the pack (the Werewolves and the cards that wake with them) learns which other players were dealt pack cards and, under the Den Census rule, which roles lie in the centre. *Automatic.* |
| 10 | The allies learn the Werewolves (`allies`) | Gathering and disguises | group | Whisperer, Forger, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Fogbank, Counterfeiter, Hush, Moonsage, Pale Herald, Stray Herder, Horse Thief, Stray Outrider, Blinkered Sage | Every wolf ally that is not in the pack learns which players were dealt Werewolf cards. The Werewolves are not told who their allies are. *Automatic.* |
| 11 | The yokemates meet (`yoke`) | Gathering and disguises | group | Yokemate | Every Yokemate learns which other players were dealt one. *Automatic.* |
| 12 | The lone wolf's scent (`scent`) | Gathering and disguises | read-only | Werewolf | A pack card with no other pack card at the table may learn which team one player's card is on. *Optional.* *Conditional.* |
| 13 | The lone wolf's scent (Pale Foal) (`scent-palefoal`) | Gathering and disguises | read-only | Pale Foal | A pack card with no other pack card at the table may learn which team one player's card is on. *Optional.* *Conditional.* |
| 14 | The lone wolf's scent (Stalking Horse) (`scent-stalkinghorse`) | Gathering and disguises | read-only | Stalking Horse | A pack card with no other pack card at the table may learn which team one player's card is on. *Optional.* *Conditional.* |
| 15 | Cast a glamour (`glamour`) | Gathering and disguises | mutating | Glamour | Disguises one card as a chosen role: every look at it shows that role until dawn, wherever the card moves. |
| 16 | Lead a look astray (`wisp`) | Gathering and disguises | mutating | Will-o'-Wisp | Makes one card show a random wrong role to every look until dawn. |
| 17 | Pick up a trail (`track`) | Gathering and disguises | read-only | Tracker | Is told the seat of one player dealt a scout (a Centaur-team card that learns something at night), and which card it was. *Automatic.* |
| 18 | Veil a player's eyes (`veil`) | Gathering and disguises | mutating | Mistweaver | Makes every centre card one player looks at tonight show a chosen role. |
| 19 | Fog a player's eyes (`fog`) | Gathering and disguises | mutating | Fogbank | Makes every centre card one player looks at tonight show a random wrong role. |
| 20 | Cast a mirage (`mirage`) | Gathering and disguises | mutating | Mirage | Disguises a card that is not the caster's own as a chosen role until dawn. |
| 21 | Sire a Werewolf (`sire`) | Gathering and disguises | mutating | Sire | Must swap another player's card with a Werewolf card from the centre. That player is not told. *Conditional.* |
| 22 | Lay the egg (`egg`) | Looks | mutating | Cuckoo | Looks at one player's card, then lays an egg on a player; everyone sees the egg at dawn. |
| 23 | Read a card (`read`) | Looks | read-only | Sage | Looks at one other player's card. |
| 24 | Read a card (Moonsage) (`read-moonsage`) | Looks | read-only | Moonsage | Looks at one other player's card. |
| 25 | Read a card (Hollow Sage) (`read-hollowsage`) | Looks | read-only | Hollow Sage | Looks at one other player's card. |
| 26 | Pry into a card (`pry`) | Looks | read-only | Keen-Eye | May look at one other player's card. *Optional.* *Conditional.* |
| 27 | Read the stars (`stargaze`) | Looks | read-only | Stargazer | Looks at one other player's card, or at two centre cards. *Conditional.* |
| 28 | Read in the Sage's place (`apprentice`) | Looks | read-only | Apprentice Sage | Learns whether a player was dealt a Sage; if none was, looks at one other player's card. *Conditional.* |
| 29 | Look for a side (`turn`) | Looks | mutating | Turncoat | Looks at up to two other players' cards, one at a time; at the first that is not on the Centaur team, becomes a passive copy of it and stops. *Conditional.* |
| 30 | Weigh two players (`compare`) | Looks | read-only | Assayer | Chooses two other players and learns whether their cards look to be on the same team. |
| 31 | Read two cards (`attest`) | Looks | read-only | Notary | Looks at two other players' cards. A sealed report by day comes from this look. |
| 32 | Look at the centre (`glance`) | Looks | read-only | Foal | Looks at one centre card. |
| 33 | Look at the centre (Dun Foal) (`glance-duncentaur`) | Looks | read-only | Dun Foal | Looks at one centre card. |
| 34 | Look at the centre (Firefly) (`glance-firefly`) | Looks | read-only | Firefly | Looks at one centre card. |
| 35 | Look at the centre (Gadfly) (`glance-gadfly`) | Looks | read-only | Gadfly | Looks at one centre card. |
| 36 | Proclaim (`proclaim`) | Looks | mutating | Herald | Chooses two centre cards: at dawn everyone is shown that at least one of them is a certain role. |
| 37 | Proclaim (Pale Herald) (`proclaim-paleherald`) | Looks | mutating | Pale Herald | Chooses two centre cards: at dawn everyone is shown that at least one of them is a certain role. |
| 38 | Forge a proclamation (`forge`) | Looks | mutating | Forger | Sees what has been proclaimed tonight, then adds a forged proclamation that looks exactly the same. |
| 39 | Poach a card (`poach`) | Steals and swaps | mutating | Poacher | Must swap cards with a player, then looks at the card taken. |
| 40 | Peek and trade (`rustle`) | Steals and swaps | mutating | Rustler | Looks at one other player's card, then may trade cards with them. |
| 41 | Peek and trade (Dusk Rustler) (`rustle-duskrustler`) | Steals and swaps | mutating | Dusk Rustler | Looks at one other player's card, then may trade cards with them. |
| 42 | Cut a purse (`steal`) | Steals and swaps | mutating | Cutpurse | May swap cards with a player, then looks at the card taken. *Optional.* |
| 43 | Pick a pocket (`lift`) | Steals and swaps | mutating | Pickpocket | Must swap cards with a player, blind. |
| 44 | Jostle a neighbour (`jostle`) | Steals and swaps | mutating | Stablemate | Must swap cards with a neighbour, blind. |
| 45 | Drift to the centre (`drift`) | Steals and swaps | mutating | Drifter | Must swap its card with a centre card, then looks at the card taken. |
| 46 | Wander off (`wander`) | Steals and swaps | mutating | Nomad | Must swap cards with a centre card, blind. |
| 47 | Shoe a horse (`shoe`) | Steals and swaps | mutating | Farrier | Looks at one centre card, then may give it to itself or to the next seat clockwise. |
| 48 | Stable a horse (`stable`) | Steals and swaps | mutating | Ostler | May look at a centre card; if it does, must swap it with any player's card. *Conditional.* |
| 49 | Wrangle two cards (`wrangle`) | Steals and swaps | mutating | Wrangler | May swap two other players' cards, seeing neither. *Optional.* |
| 50 | Wrangle two cards (Horse Thief) (`wrangle-horsethief`) | Steals and swaps | mutating | Horse Thief | May swap two other players' cards, seeing neither. *Optional.* |
| 51 | Bolt through the herd (`bolt`) | Steals and swaps | mutating | Brumby | May swap any two players' cards, its own included, seeing neither. *Optional.* |
| 52 | Make a match (`matchmake`) | Steals and swaps | mutating | Matchmaker | Looks at one other player's card, then may swap it with a third player's card, seeing that one not at all. |
| 53 | Stampede (`stampede`) | Steals and swaps | mutating | Spooker | Moves three cards one place along, seeing none of them. |
| 54 | Stampede (Drover) (`stampede-drover`) | Steals and swaps | mutating | Drover | Moves three cards one place along, seeing none of them. |
| 55 | Count the strays (`count`) | After the moves | read-only | Herder | Learns how many Werewolf cards lie in the centre at that moment. *Automatic.* |
| 56 | Count the strays (Stray Herder) (`count-strayherder`) | After the moves | read-only | Stray Herder | Learns how many Werewolf cards lie in the centre at that moment. *Automatic.* |
| 57 | Count the strays (Grey Herder) (`count-greyherder`) | After the moves | read-only | Grey Herder | Learns how many Werewolf cards lie in the centre at that moment. *Automatic.* |
| 58 | Keep the den (`den`) | After the moves | read-only | Den Keeper | Looks at the cards of the players who, by now, believe they are Werewolves. *Automatic.* |
| 59 | Bond to a player (`bond`) | After the moves | mutating | Oxpecker | Looks at one player's card and bonds to that seat. |
| 60 | Arrive late (`lateswap`) | Late movers | mutating | Latecomer | Must swap cards with a player, blind, after the other movers. |
| 61 | Check the watch (`watch`) | Last word | read-only | Sentry | Learns whether its own card and each neighbour's card has been moved tonight. *Automatic.* |
| 62 | Count what moved (`picket`) | Last word | read-only | Picket | Learns how many cards moved tonight among its own and its neighbours'. *Automatic.* |
| 63 | Bite (`bite`) | Last word | mutating | Biter | Looks at one player's true card, then may bite them: at dawn they join the Werewolf team. |
| 64 | Count the flanks (`flank`) | Last word | read-only | Outrider | Learns how many of its two neighbours are on the Werewolf team at that moment (bitten players included). *Automatic.* |
| 65 | Count the flanks (Stray Outrider) (`flank-strayoutrider`) | Last word | read-only | Stray Outrider | Learns how many of its two neighbours are on the Werewolf team at that moment (bitten players included). *Automatic.* |
| 66 | Start awake (`wake`) | Last word | read-only | Night Mare | Looks at its own card as it lies at the end of the night. *Automatic.* |
| 67 | Tend to the seers (`tend`) | Last word | read-only | Groom | Looks at the card, as it lies at the end of the night, of every player dealt a Stargazer, a Sage, an Apprentice Sage or a Foal. *Automatic.* |
| 68 | Hold up a torch (`unmask`) | Last word | mutating | Torchbearer | May look at one other player's card; if it shows a Centaur-team card, everyone is shown it at dawn. *Optional.* |
| 69 | Read the dew (`dew`) | Last word | read-only | Dewreader | Learns which players looked at or moved a card tonight. *Automatic.* |
| 70 | Count the glances (`preen`) | Last word | read-only | Show Pony | Learns how many other players looked tonight at the card in front of it. *Automatic.* |
| 71 | Overhear a role (`listen`) | Last word | read-only | Eavesdropper | Names a role and gets a copy of everything its holder has learned tonight. |

### Every character and its actions

| Character | Actions (default entry) |
| --- | --- |
| Werewolf | The pack wakes (9); The lone wolf's scent (12) |
| Stalking Horse | The pack wakes (9); The lone wolf's scent (Stalking Horse) (14) |
| Glamour | The pack wakes (9); Cast a glamour (15) |
| Moon-Thief | The pack wakes (9) |
| Tracker | The pack wakes (9); Pick up a trail (17) |
| Whisperer | The allies learn the Werewolves (10) |
| Forger | The allies learn the Werewolves (10); Forge a proclamation (38) |
| Spooker | The allies learn the Werewolves (10); Stampede (53) |
| Eavesdropper | The pack wakes (9); Overhear a role (71) |
| Biter | The pack wakes (9); Bite (63) |
| Will-o'-Wisp | The allies learn the Werewolves (10); Lead a look astray (16) |
| Den Keeper | The allies learn the Werewolves (10); Keep the den (58) |
| Whelp | The allies learn the Werewolves (10) |
| Mistweaver | The allies learn the Werewolves (10); Veil a player's eyes (18) |
| Fogbank | The allies learn the Werewolves (10); Fog a player's eyes (19) |
| Poacher | Poach a card (39) |
| Counterfeiter | The allies learn the Werewolves (10) |
| Hush | The allies learn the Werewolves (10) |
| Sage | Read a card (23) |
| Apprentice Sage | Read in the Sage's place (28) |
| Foal | Look at the centre (32) |
| Herald | Proclaim (36) |
| Notary | Read two cards (31) |
| Turncoat | Look for a side (29) |
| Rustler | Peek and trade (40) |
| Farrier | Shoe a horse (47) |
| Cutpurse | Cut a purse (42) |
| Pickpocket | Pick a pocket (43) |
| Stablemate | Jostle a neighbour (44) |
| Nomad | Wander off (46) |
| Ostler | Stable a horse (48) |
| Drifter | Drift to the centre (45) |
| Herder | Count the strays (55) |
| Outrider | Count the flanks (64) |
| Latecomer | Arrive late (60) |
| Wrangler | Wrangle two cards (49) |
| Matchmaker | Make a match (52) |
| Sentry | Check the watch (61) |
| Phoenix | Know your kin (4) |
| Kindler | The brood gathers (3) |
| Lure | The brood gathers (3); Dress a card for the pyre (5) |
| False Witness | The brood gathers (3) |
| Ember-Carrier | The brood gathers (3); Carry the ember (8) |
| Heavy Hand | The brood gathers (3) |
| Heir | The brood gathers (3) |
| Cuckoo | Lay the egg (22) |
| Oxpecker | Bond to a player (59) |
| Gadfly | Look at the centre (Gadfly) (35) |
| Gleaner | Glean a role (1) |
| Echo | Echo a role (2) |
| Moonsage | The allies learn the Werewolves (10); Read a card (Moonsage) (24) |
| Dun Foal | Look at the centre (Dun Foal) (33) |
| Pale Herald | The allies learn the Werewolves (10); Proclaim (Pale Herald) (37) |
| Dusk Rustler | Peek and trade (Dusk Rustler) (41) |
| Hollow Sage | Read a card (Hollow Sage) (25) |
| Stray Herder | The allies learn the Werewolves (10); Count the strays (Stray Herder) (56) |
| Horse Thief | The allies learn the Werewolves (10); Wrangle two cards (Horse Thief) (50) |
| Stray Outrider | The allies learn the Werewolves (10); Count the flanks (Stray Outrider) (65) |
| Mirage | The pack wakes (9); Cast a mirage (20) |
| Grey Herder | The pack wakes (9); Count the strays (Grey Herder) (57) |
| Sire | The pack wakes (9); Sire a Werewolf (21) |
| Keen-Eye | The pack wakes (9); Pry into a card (26) |
| Yokemate | The yokemates meet (11) |
| Stargazer | Read the stars (27) |
| Dewreader | Read the dew (69) |
| Brumby | Bolt through the herd (51) |
| Night Mare | Start awake (66) |
| Groom | Tend to the seers (67) |
| Torchbearer | Hold up a torch (68) |
| Drover | Stampede (Drover) (54) |
| Blinkered Sage | The allies learn the Werewolves (10) |
| Show Pony | Count the glances (70) |
| Pale Foal | The pack wakes (9); The lone wolf's scent (Pale Foal) (13) |
| Assayer | Weigh two players (30) |
| Picket | Count what moved (62) |
| Brander | The brood gathers (3); Brand a card (6) |
| Stoker | The brood gathers (3); Stoke the fire (7) |
| Firefly | Look at the centre (Firefly) (34) |

Roles with no night action: Stalwart, Bellwether, Chiron, Signet, Old Nag, Sleeper, Day Mare, Yearling, Mule, Warder, Moonstruck, Scapegoat.

## 9. Every card

Cards are in two libraries. The **primary** library is the lean set offered first when building a deck, chosen from the
balance research (docs/design/library.md): Werewolf, Spooker, Hush, Sage, Foal, Rustler, Cutpurse, Pickpocket, Ostler, Herder, Wrangler, Sentry, Phoenix, Kindler, Lure, Ember-Carrier, Echo, Moonsage, Hollow Sage, Stray Herder, Mirage, Drover, Pale Foal, Assayer. Every other card is in the **extended**
library: fully playable, one click away in the deck builder and the roles gallery, and addable by id (`setup.addRole`).

## Werewolf team

### Werewolf (`werewolf`)

- **Library:** primary (shown first when building a deck). **In one line:** Meets the pack. Alone, scents a team.
- **Team:** Werewolf team. **Counts as a Werewolf:** yes. **Pack:** wakes knowing the other pack seats and gets the census. Tags: wolf, pack. Copies allowed: up to 12.
- **Night:** performs The pack wakes (`pack`, a group action; entry 9 of the full roster's default night order, with Stalking Horse, Glamour, Moon-Thief, Tracker, Eavesdropper, Biter, Mirage, Grey Herder, Sire, Keen-Eye, Pale Foal); and The lone wolf's scent (`scent`; entry 12 of the full roster's default night order).
  - *Meet the pack* (automatic): learns which other seats were DEALT a card tagged "pack" (journal label "The pack"); then learns the roles DEALT to the centre (not where, not what is there now), per the Den Census rule.
  - *Alone: scent a player* (OPTIONAL (may be declined)): only if no other player was dealt a "pack" card; chooses another player's card; sees only the team of the chosen card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **One Night Ultimate Werewolf name:** Werewolf. Alone, it learns one player's team instead of seeing a centre card.
- **Card text:** You wake with the pack: you learn which other players were dealt pack cards and, by the table's Den Census, which roles were dealt to the centre (not where). If you are the only pack card dealt to a player, you may also learn which team one player's card is on. Your team wins if no Werewolf is eliminated or, under the Blood Price, if at least as many Centaurs fall as Werewolves.

### Stalking Horse (`stalkinghorse`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Knows the pack. Voted out, wolves win.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. **Pack:** wakes knowing the other pack seats and gets the census. Tags: pack. Copies allowed: up to 12.
- **Night:** performs The pack wakes (`pack`, a group action; entry 9 of the full roster's default night order, with Werewolf, Glamour, Moon-Thief, Tracker, Eavesdropper, Biter, Mirage, Grey Herder, Sire, Keen-Eye, Pale Foal); and The lone wolf's scent (Stalking Horse) (`scent-stalkinghorse`; entry 14 of the full roster's default night order).
  - *Meet the pack* (automatic): learns which other seats were DEALT a card tagged "pack" (journal label "The pack"); then learns the roles DEALT to the centre (not where, not what is there now), per the Den Census rule.
  - *Alone: scent a player* (OPTIONAL (may be declined)): only if no other player was dealt a "pack" card; chooses another player's card; sees only the team of the chosen card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team; if its holder is eliminated, the Werewolf team wins the main result outright (unless a burning denies it).
- **Card text:** You wake with the pack: you learn which other players were dealt pack cards and, by the table's Den Census, which roles were dealt to the centre (not where). If you are the only pack card dealt to a player, you may also learn which team one player's card is on. You are not a Werewolf: if whoever holds this card is eliminated, the Werewolf team wins, even if a Werewolf falls too.

### Glamour (`glamour`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Disguises one card as any role.
- **Team:** Werewolf team. **Counts as a Werewolf:** yes. **Pack:** wakes knowing the other pack seats and gets the census. Tags: wolf, pack. Copies allowed: up to 12.
- **Night:** performs The pack wakes (`pack`, a group action; entry 9 of the full roster's default night order, with Werewolf, Stalking Horse, Moon-Thief, Tracker, Eavesdropper, Biter, Mirage, Grey Herder, Sire, Keen-Eye, Pale Foal); and Cast a glamour (`glamour`; entry 15 of the full roster's default night order).
  - *Meet the pack* (automatic): learns which other seats were DEALT a card tagged "pack" (journal label "The pack"); then learns the roles DEALT to the centre (not where, not what is there now), per the Den Census rule.
  - *Cast a glamour* (MANDATORY): chooses your own card or another player's card or a centre card; names any role in the deck; distorts the chosen card: until dawn every look at it (except Werewolf-team looks) shows the role they name; it travels with the card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You are a Werewolf. You wake with the pack: you learn which other players were dealt pack cards and, by the table's Den Census, which roles were dealt to the centre (not where). Then choose any card, your own included, and any role in the deck: until dawn every look at that card shows that role, wherever it moves. The Werewolf team's looks and the Herder's count see the truth.

### Moon-Thief (`moonthief`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** May swap two players' cards by day.
- **Team:** Werewolf team. **Counts as a Werewolf:** yes. **Pack:** wakes knowing the other pack seats and gets the census. Tags: wolf, pack. Copies allowed: up to 12.
- **Night:** performs The pack wakes (`pack`, a group action; entry 9 of the full roster's default night order, with Werewolf, Stalking Horse, Glamour, Tracker, Eavesdropper, Biter, Mirage, Grey Herder, Sire, Keen-Eye, Pale Foal).
  - *Meet the pack* (automatic): learns which other seats were DEALT a card tagged "pack" (journal label "The pack"); then learns the roles DEALT to the centre (not where, not what is there now), per the Den Census rule.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** the player DEALT it may queue a swap of two other players' cards during discussion or the vote; it happens as the vote ends, before counting (day_queueSwap).
- **Win:** with the Werewolf team.
- **Card text:** You are a Werewolf. You wake with the pack: you learn which other players were dealt pack cards and, by the table's Den Census, which roles were dealt to the centre (not where). If the table's "Moon-Thief's day swap" rule is on, the player dealt this card may secretly choose two other players by day: their cards swap as the voting ends, before anything is counted.

### Tracker (`tracker`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Learns a scout's seat and card.
- **Team:** Werewolf team. **Counts as a Werewolf:** yes. **Pack:** wakes knowing the other pack seats and gets the census. Tags: wolf, pack. Copies allowed: up to 12.
- **Night:** performs The pack wakes (`pack`, a group action; entry 9 of the full roster's default night order, with Werewolf, Stalking Horse, Glamour, Moon-Thief, Eavesdropper, Biter, Mirage, Grey Herder, Sire, Keen-Eye, Pale Foal); and Pick up a trail (`track`; entry 17 of the full roster's default night order).
  - *Meet the pack* (automatic): learns which other seats were DEALT a card tagged "pack" (journal label "The pack"); then learns the roles DEALT to the centre (not where, not what is there now), per the Den Census rule.
  - *Pick up a trail* (automatic): learns which other seats were DEALT a card tagged "scout" (only 1, chosen at random), and which card each was dealt (journal label "A scout").
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You are a Werewolf. You wake with the pack: you learn which other players were dealt pack cards and, by the table's Den Census, which roles were dealt to the centre (not where). You also learn the seat and the card of one random player dealt a scout: a Centaur-team card that learns something at night.

### Whisperer (`whisperer`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Not a Werewolf. Knows every Werewolf.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 10 of the full roster's default night order, with Forger, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Fogbank, Counterfeiter, Hush, Moonsage, Pale Herald, Stray Herder, Horse Thief, Stray Outrider, Blinkered Sage).
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **One Night Ultimate Werewolf name:** Minion. If no player holds a Werewolf, it counts as one, so it must survive the vote.
- **Card text:** You are a wolf ally: on the Werewolf team, but not a Werewolf. At night you learn which players were dealt Werewolf cards; they are not told about you. You have no other power. Eliminating this card's holder counts for neither side (but if no player holds a Werewolf card, everyone on the Werewolf team counts as a Werewolf).

### Forger (`forger`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Not a Werewolf. Forges a Herald's news.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 10 of the full roster's default night order, with Whisperer, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Fogbank, Counterfeiter, Hush, Moonsage, Pale Herald, Stray Herder, Horse Thief, Stray Outrider, Blinkered Sage); and Forge a proclamation (`forge`; entry 38 of the full roster's default night order).
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
  - *See the Herald's proclamation* (automatic): sees what the Herald proclaimed so far tonight (or that nothing was).
  - *Forge a proclamation* (MANDATORY): chooses 2 different cards (each a centre card); names any role in the deck; adds a forged proclamation "at least one of the two chosen centre cards is a <named role>", published at dawn exactly as the Herald's, in random order with the real ones.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You are a wolf ally: on the Werewolf team, but not a Werewolf. At night you learn which players were dealt Werewolf cards; they are not told about you. You see what the Herald proclaimed, if anything. Then choose two centre cards and any role in the deck: at dawn everyone is told that at least one of those cards is that role, exactly as if the Herald had said it. Eliminating this card's holder counts for neither side (but if no player holds a Werewolf card, everyone on the Werewolf team counts as a Werewolf).

### Spooker (`spooker`)

- **Library:** primary (shown first when building a deck). **In one line:** Not a Werewolf. Shuffles three cards.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 10 of the full roster's default night order, with Whisperer, Forger, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Fogbank, Counterfeiter, Hush, Moonsage, Pale Herald, Stray Herder, Horse Thief, Stray Outrider, Blinkered Sage); and Stampede (`stampede`; entry 53 of the full roster's default night order).
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
  - *Stampede three cards* (MANDATORY): chooses 3 different cards (each another player's card or a centre card); moves the chosen cards one place along (first to second's place, second to third's, third to first's), seeing none of them.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You are a wolf ally: on the Werewolf team, but not a Werewolf. At night you learn which players were dealt Werewolf cards; they are not told about you. Choose three cards other than your own, from players or the centre. The first moves to the second's place, the second to the third's and the third to the first's. You see none of them. Eliminating this card's holder counts for neither side (but if no player holds a Werewolf card, everyone on the Werewolf team counts as a Werewolf).

### Eavesdropper (`eavesdropper`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Overhears one role's night.
- **Team:** Werewolf team. **Counts as a Werewolf:** yes. **Pack:** wakes knowing the other pack seats and gets the census. Tags: wolf, pack. Copies allowed: up to 12.
- **Night:** performs The pack wakes (`pack`, a group action; entry 9 of the full roster's default night order, with Werewolf, Stalking Horse, Glamour, Moon-Thief, Tracker, Biter, Mirage, Grey Herder, Sire, Keen-Eye, Pale Foal); and Overhear a role (`listen`; entry 71 of the full roster's default night order).
  - *Meet the pack* (automatic): learns which other seats were DEALT a card tagged "pack" (journal label "The pack"); then learns the roles DEALT to the centre (not where, not what is there now), per the Den Census rule.
  - *Name a role to overhear* (MANDATORY): names a role in the deck that acts at night and is not of the pack (not itself); names a role; receives a copy of everything the first player clockwise who was DEALT it learned tonight (or, if nobody was, a ghost result per the table rule).
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You are a Werewolf. You wake with the pack: you learn which other players were dealt pack cards and, by the table's Den Census, which roles were dealt to the centre (not where). Then name a role in the deck that acts at night outside the pack: you learn everything its holder learned (with two holders, the first clockwise from you). If no player was dealt it, you get a true result as if you had held it, by the table's ghost rule, and are not told so.

### Biter (`biter`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Sees a player's card, may bite them.
- **Team:** Werewolf team. **Counts as a Werewolf:** yes. **Pack:** wakes knowing the other pack seats and gets the census. Tags: wolf, pack. Copies allowed: up to 12.
- **Night:** performs The pack wakes (`pack`, a group action; entry 9 of the full roster's default night order, with Werewolf, Stalking Horse, Glamour, Moon-Thief, Tracker, Eavesdropper, Mirage, Grey Herder, Sire, Keen-Eye, Pale Foal); and Bite (`bite`; entry 63 of the full roster's default night order).
  - *Meet the pack* (automatic): learns which other seats were DEALT a card tagged "pack" (journal label "The pack"); then learns the roles DEALT to the centre (not where, not what is there now), per the Den Census rule.
  - *Look at a player's true card* (MANDATORY): chooses another player's card; sees the role of the chosen card.
  - *Bite them?* (OPTIONAL (may be declined)): bites the player at the looked-at seat: unless their card is on the Werewolf team, they join the Werewolf team at dawn (told privately).
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You are a Werewolf. You wake with the pack: you learn which other players were dealt pack cards and, by the table's Den Census, which roles were dealt to the centre (not where). Last of all, look at another player's true card, then choose whether to bite them. Unless their card is on the Werewolf team, they join it at dawn, though not as a Werewolf, and are told (and told your seat, if the table's rule says so).

### Will-o'-Wisp (`wisp`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Not a Werewolf. Makes a card look wrong.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 10 of the full roster's default night order, with Whisperer, Forger, Spooker, Den Keeper, Whelp, Mistweaver, Fogbank, Counterfeiter, Hush, Moonsage, Pale Herald, Stray Herder, Horse Thief, Stray Outrider, Blinkered Sage); and Lead a look astray (`wisp`; entry 16 of the full roster's default night order).
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
  - *Lead a look astray* (MANDATORY): chooses your own card or another player's card or a centre card; distorts the chosen card: until dawn every look at it (except Werewolf-team looks) shows one random other role from the deck, drawn once; it travels with the card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You are a wolf ally: on the Werewolf team, but not a Werewolf. At night you learn which players were dealt Werewolf cards; they are not told about you. Choose any card, your own included: until dawn every look at it shows one wrong role, drawn at random from the deck, wherever it moves. The Werewolf team's looks and the Herder's count see the truth. Eliminating this card's holder counts for neither side (but if no player holds a Werewolf card, everyone on the Werewolf team counts as a Werewolf).

### Den Keeper (`denkeeper`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Not a Werewolf. Sees would-be wolves' cards.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 10 of the full roster's default night order, with Whisperer, Forger, Spooker, Will-o'-Wisp, Whelp, Mistweaver, Fogbank, Counterfeiter, Hush, Moonsage, Pale Herald, Stray Herder, Horse Thief, Stray Outrider, Blinkered Sage); and Keep the den (`den`; entry 58 of the full roster's default night order).
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
  - *Keep the den* (automatic): sees the card, as it is now, of every other player who believes they hold a card tagged "wolf" (what they were dealt, unless they have since learned otherwise about their own card); none if nobody does (journal label "Players who believe they are Werewolves").
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **One Night Ultimate Werewolf name:** Squire. It sees the cards of players who still believe they are Werewolves. If no player holds a Werewolf, it counts as one.
- **Card text:** You are a wolf ally: on the Werewolf team, but not a Werewolf. At night you learn which players were dealt Werewolf cards; they are not told about you. After the cards have moved, you look at the card of every other player who still believes they hold a Werewolf. You see each card as it is now, so you can spot a Werewolf whose card was moved without their knowing. Eliminating this card's holder counts for neither side (but if no player holds a Werewolf card, everyone on the Werewolf team counts as a Werewolf).

### Whelp (`whelp`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Becomes a Werewolf if nobody holds one.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 10 of the full roster's default night order, with Whisperer, Forger, Spooker, Will-o'-Wisp, Den Keeper, Mistweaver, Fogbank, Counterfeiter, Hush, Moonsage, Pale Herald, Stray Herder, Horse Thief, Stray Outrider, Blinkered Sage).
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team; if no player holds a Werewolf card at dawn, this card becomes a Werewolf for the rest of the game (its holder is told, with the census under the Den Census rule).
- **Card text:** You are a wolf ally: on the Werewolf team, but not a Werewolf. At night you learn which players were dealt Werewolf cards; they are not told about you. If no player holds a Werewolf card at dawn, this card becomes a Werewolf for the rest of the game. Its holder is told, and learns what the Den Census tells the pack. Eliminating this card's holder counts for neither side (but if no player holds a Werewolf card, everyone on the Werewolf team counts as a Werewolf).

### Mistweaver (`mistweaver`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Not a Werewolf. Rigs centre looks for one.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 10 of the full roster's default night order, with Whisperer, Forger, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Fogbank, Counterfeiter, Hush, Moonsage, Pale Herald, Stray Herder, Horse Thief, Stray Outrider, Blinkered Sage); and Veil a player's eyes (`veil`; entry 18 of the full roster's default night order).
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
  - *Veil a player's eyes* (MANDATORY): chooses another player's card; names any role in the deck; veils the chosen player: tonight every centre card they look at shows the role named.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You are a wolf ally: on the Werewolf team, but not a Werewolf. At night you learn which players were dealt Werewolf cards; they are not told about you. Choose another player and any role in the deck: every centre card they look at tonight shows that role. They are not told. Eliminating this card's holder counts for neither side (but if no player holds a Werewolf card, everyone on the Werewolf team counts as a Werewolf).

### Fogbank (`fogbank`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Not a Werewolf. Fogs centre looks for one.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 10 of the full roster's default night order, with Whisperer, Forger, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Counterfeiter, Hush, Moonsage, Pale Herald, Stray Herder, Horse Thief, Stray Outrider, Blinkered Sage); and Fog a player's eyes (`fog`; entry 19 of the full roster's default night order).
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
  - *Fog a player's eyes* (MANDATORY): chooses another player's card; veils the chosen player: tonight every centre card they look at shows a random wrong role, drawn at each look.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You are a wolf ally: on the Werewolf team, but not a Werewolf. At night you learn which players were dealt Werewolf cards; they are not told about you. Choose another player: every centre card they look at tonight shows a wrong role, drawn at random. They are not told. Eliminating this card's holder counts for neither side (but if no player holds a Werewolf card, everyone on the Werewolf team counts as a Werewolf).

### Poacher (`poacher`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Not a Werewolf. Must swap, then looks.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs Poach a card (`poach`; entry 39 of the full roster's default night order).
  - *Swap with a player* (MANDATORY): chooses another player's card; swaps their own card with it; then sees the role of their own (new) card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You start on the Werewolf team, but you are not a Werewolf. You must swap cards with another player, then you look at your new card and join its team. They are not told. Eliminating this card's holder counts for neither side (but if no player holds a Werewolf card, everyone on the Werewolf team counts as a Werewolf).

### Counterfeiter (`counterfeiter`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Not a Werewolf. Forges one sealed message.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 10 of the full roster's default night order, with Whisperer, Forger, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Fogbank, Hush, Moonsage, Pale Herald, Stray Herder, Horse Thief, Stray Outrider, Blinkered Sage).
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** once, the player DEALT it posts a forged Signet or Notary seal, identical to a real one until the end (chat_forgeSeal).
- **Win:** with the Werewolf team.
- **Card text:** You are a wolf ally: on the Werewolf team, but not a Werewolf. At night you learn which players were dealt Werewolf cards; they are not told about you. Once by day you may post one sealed message as a role in the deck that seals: free text as the Signet, or as the Notary "at night, at least one of <A>'s and <B>'s cards was a <role>". It looks exactly like a real one. Eliminating this card's holder counts for neither side (but if no player holds a Werewolf card, everyone on the Werewolf team counts as a Werewolf).

### Hush (`hush`)

- **Library:** primary (shown first when building a deck). **In one line:** Not a Werewolf. Cuts one player off.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 10 of the full roster's default night order, with Whisperer, Forger, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Fogbank, Counterfeiter, Moonsage, Pale Herald, Stray Herder, Horse Thief, Stray Outrider, Blinkered Sage).
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** once, the player DEALT it may cut another player off for the cut length, exactly as a dropped connection (day_cutLine).
- **Win:** with the Werewolf team.
- **Card text:** You are a wolf ally: on the Werewolf team, but not a Werewolf. At night you learn which players were dealt Werewolf cards; they are not told about you. Once by day you may cut another player off for the table's set time: nothing they send goes through and nothing new reaches them. Everyone sees it as a dropped connection until the results. Eliminating this card's holder counts for neither side (but if no player holds a Werewolf card, everyone on the Werewolf team counts as a Werewolf).

### Moonsage (`moonsage`)

- **Library:** primary (shown first when building a deck). **In one line:** Not a Werewolf. Reads, passes as Sage.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 10 of the full roster's default night order, with Whisperer, Forger, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Fogbank, Counterfeiter, Hush, Pale Herald, Stray Herder, Horse Thief, Stray Outrider, Blinkered Sage); and Read a card (Moonsage) (`read-moonsage`; entry 24 of the full roster's default night order). A shadow twin of the Sage.
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
  - *Read a player's card* (MANDATORY): chooses another player's card; sees the role of the chosen card.
- **A look at this card shows:** a Sage (it passes for its original), except to Werewolf-team looks.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You are a wolf ally: on the Werewolf team, but not a Werewolf. At night you learn which players were dealt Werewolf cards; they are not told about you. At night you do exactly what the Sage does: look at one other player's card. Every look at your card shows a Sage, except the Werewolf team's. Eliminating this card's holder counts for neither side (but if no player holds a Werewolf card, everyone on the Werewolf team counts as a Werewolf).

### Dun Foal (`duncentaur`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Werewolf who looks at a centre card.
- **Team:** Werewolf team. **Counts as a Werewolf:** yes. Tags: wolf. Copies allowed: up to 12.
- **Night:** performs Look at the centre (Dun Foal) (`glance-duncentaur`; entry 33 of the full roster's default night order). A shadow twin of the Foal.
  - *Look at a centre card* (MANDATORY): chooses a centre card; sees the role of the chosen card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You are a Werewolf, but not of the pack: you and the pack are not told about each other. At night you do exactly what the Foal does: look at one centre card. A look at your card shows the Dun Foal.

### Pale Herald (`paleherald`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Not a Werewolf. Proclaims, passes as Herald.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 10 of the full roster's default night order, with Whisperer, Forger, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Fogbank, Counterfeiter, Hush, Moonsage, Stray Herder, Horse Thief, Stray Outrider, Blinkered Sage); and Proclaim (Pale Herald) (`proclaim-paleherald`; entry 37 of the full roster's default night order). A shadow twin of the Herald.
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
  - *Proclaim two centre cards* (MANDATORY): chooses 2 different cards (each a centre card); publishes to everyone "at least one of these two centre cards is a <role>", the role being what one of the two (chosen at random) shows right now; at dawn, without saying who proclaimed, indistinguishable from a Forger's.
- **A look at this card shows:** a Herald (it passes for its original), except to Werewolf-team looks.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You are a wolf ally: on the Werewolf team, but not a Werewolf. At night you learn which players were dealt Werewolf cards; they are not told about you. At night you do exactly what the Herald does: choose two centre cards. At dawn everyone is told that at least one of them is a certain role: the role of one of the two, picked at random. Nobody is told who proclaimed it, and a Forger's proclamation looks the same. Every look at your card shows a Herald, except the Werewolf team's. Eliminating this card's holder counts for neither side (but if no player holds a Werewolf card, everyone on the Werewolf team counts as a Werewolf).

### Dusk Rustler (`duskrustler`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Werewolf who peeks, may trade.
- **Team:** Werewolf team. **Counts as a Werewolf:** yes. Tags: wolf. Copies allowed: up to 12.
- **Night:** performs Peek and trade (Dusk Rustler) (`rustle-duskrustler`; entry 41 of the full roster's default night order). A shadow twin of the Rustler.
  - *Peek at a player's card* (MANDATORY): chooses another player's card; sees the role of the chosen card.
  - *Trade cards with them?* (OPTIONAL (may be declined)): swaps their own card with it.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You are a Werewolf, but not of the pack: you and the pack are not told about each other. At night you do exactly what the Rustler does: look at one other player's card. You may then swap your card with it and join its team. A look at your card shows the Dusk Rustler.

### Hollow Sage (`hollowsage`)

- **Library:** primary (shown first when building a deck). **In one line:** A Werewolf: reads, passes as Sage.
- **Team:** Werewolf team. **Counts as a Werewolf:** yes. Tags: wolf. Copies allowed: up to 12.
- **Night:** performs Read a card (Hollow Sage) (`read-hollowsage`; entry 25 of the full roster's default night order). A shadow twin of the Sage.
  - *Read a player's card* (MANDATORY): chooses another player's card; sees the role of the chosen card.
- **A look at this card shows:** a Sage (it passes for its original), except to Werewolf-team looks.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You are a Werewolf, but not of the pack: you and the pack are not told about each other. At night you do exactly what the Sage does: look at one other player's card. Every look at your card shows a Sage, except the Werewolf team's.

### Stray Herder (`strayherder`)

- **Library:** primary (shown first when building a deck). **In one line:** Not a Werewolf. Counts, passes as Herder.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 10 of the full roster's default night order, with Whisperer, Forger, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Fogbank, Counterfeiter, Hush, Moonsage, Pale Herald, Horse Thief, Stray Outrider, Blinkered Sage); and Count the strays (Stray Herder) (`count-strayherder`; entry 56 of the full roster's default night order). A shadow twin of the Herder.
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
  - *Count the strays* (automatic): learns how many cards tagged "wolf" lie in the centre right now (the truth: never distorted).
- **A look at this card shows:** a Herder (it passes for its original), except to Werewolf-team looks.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You are a wolf ally: on the Werewolf team, but not a Werewolf. At night you learn which players were dealt Werewolf cards; they are not told about you. At night you do exactly what the Herder does: after the cards have moved, you learn how many Werewolf cards are in the centre, not which. Disguises do not fool you. Every look at your card shows a Herder, except the Werewolf team's. Eliminating this card's holder counts for neither side (but if no player holds a Werewolf card, everyone on the Werewolf team counts as a Werewolf).

### Horse Thief (`horsethief`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Not a Werewolf. Swaps, passes as Wrangler.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 10 of the full roster's default night order, with Whisperer, Forger, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Fogbank, Counterfeiter, Hush, Moonsage, Pale Herald, Stray Herder, Stray Outrider, Blinkered Sage); and Wrangle two cards (Horse Thief) (`wrangle-horsethief`; entry 50 of the full roster's default night order). A shadow twin of the Wrangler.
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
  - *Swap two players' cards, blind?* (OPTIONAL (may be declined)): chooses 2 different cards (each another player's card); swaps the two cards.
- **A look at this card shows:** a Wrangler (it passes for its original), except to Werewolf-team looks.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You are a wolf ally: on the Werewolf team, but not a Werewolf. At night you learn which players were dealt Werewolf cards; they are not told about you. At night you do exactly what the Wrangler does: you may swap the cards of two other players, without looking. They are not told. Every look at your card shows a Wrangler, except the Werewolf team's. Eliminating this card's holder counts for neither side (but if no player holds a Werewolf card, everyone on the Werewolf team counts as a Werewolf).

### Stray Outrider (`strayoutrider`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Not a Werewolf. Counts, passes as Outrider.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 10 of the full roster's default night order, with Whisperer, Forger, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Fogbank, Counterfeiter, Hush, Moonsage, Pale Herald, Stray Herder, Horse Thief, Blinkered Sage); and Count the flanks (Stray Outrider) (`flank-strayoutrider`; entry 65 of the full roster's default night order). A shadow twin of the Outrider.
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
  - *Count the Werewolf team beside you* (automatic): learns how many of their two neighbours are on the Werewolf team right now (0, 1 or 2, never which): the team each actually plays for (the card held now, a copy, a bite); never distorted (journal label "Neighbours on the Werewolf team").
- **A look at this card shows:** a Outrider (it passes for its original), except to Werewolf-team looks.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You are a wolf ally: on the Werewolf team, but not a Werewolf. At night you learn which players were dealt Werewolf cards; they are not told about you. At night you do exactly what the Outrider does: at the end of the night you learn how many of your two neighbours are on the Werewolf team, not which. Disguises do not fool you, and a bitten player counts. Every look at your card shows an Outrider, except the Werewolf team's. Eliminating this card's holder counts for neither side (but if no player holds a Werewolf card, everyone on the Werewolf team counts as a Werewolf).

### Mirage (`mirage`)

- **Library:** primary (shown first when building a deck). **In one line:** Disguises another card as any role.
- **Team:** Werewolf team. **Counts as a Werewolf:** yes. **Pack:** wakes knowing the other pack seats and gets the census. Tags: wolf, pack. Copies allowed: up to 12.
- **Night:** performs The pack wakes (`pack`, a group action; entry 9 of the full roster's default night order, with Werewolf, Stalking Horse, Glamour, Moon-Thief, Tracker, Eavesdropper, Biter, Grey Herder, Sire, Keen-Eye, Pale Foal); and Cast a mirage (`mirage`; entry 20 of the full roster's default night order).
  - *Meet the pack* (automatic): learns which other seats were DEALT a card tagged "pack" (journal label "The pack"); then learns the roles DEALT to the centre (not where, not what is there now), per the Den Census rule.
  - *Cast a mirage* (MANDATORY): chooses another player's card or a centre card; names any role in the deck; distorts the chosen card: until dawn every look at it (except Werewolf-team looks) shows the role they name; it travels with the card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You are a Werewolf. You wake with the pack: you learn which other players were dealt pack cards and, by the table's Den Census, which roles were dealt to the centre (not where). Then choose any card but your own, and any role in the deck: until dawn every look at that card shows that role, wherever it moves. The Werewolf team's looks and the Herder's count see the truth.

### Grey Herder (`greyherder`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Not a Werewolf. Knows pack, counts wolves.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. **Pack:** wakes knowing the other pack seats and gets the census. Tags: pack. Copies allowed: up to 12.
- **Night:** performs The pack wakes (`pack`, a group action; entry 9 of the full roster's default night order, with Werewolf, Stalking Horse, Glamour, Moon-Thief, Tracker, Eavesdropper, Biter, Mirage, Sire, Keen-Eye, Pale Foal); and Count the strays (Grey Herder) (`count-greyherder`; entry 57 of the full roster's default night order). A shadow twin of the Herder.
  - *Meet the pack* (automatic): learns which other seats were DEALT a card tagged "pack" (journal label "The pack"); then learns the roles DEALT to the centre (not where, not what is there now), per the Den Census rule.
  - *Count the strays* (automatic): learns how many cards tagged "wolf" lie in the centre right now (the truth: never distorted).
- **A look at this card shows:** a Herder (it passes for its original), except to Werewolf-team looks.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You are on the Werewolf team, but not a Werewolf. You wake with the pack: you learn which other players were dealt pack cards and, by the table's Den Census, which roles were dealt to the centre (not where). You also do exactly what the Herder does: after the cards have moved, you learn how many Werewolf cards are in the centre, not which. Disguises do not fool you. Every look at your card shows a Herder, except the Werewolf team's. Eliminating this card's holder counts for neither side (but if no player holds a Werewolf card, everyone on the Werewolf team counts as a Werewolf).

### Sire (`sire`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Makes a player a Werewolf, unseen.
- **Team:** Werewolf team. **Counts as a Werewolf:** yes. **Pack:** wakes knowing the other pack seats and gets the census. Tags: wolf, pack. Copies allowed: up to 12.
- **Night:** performs The pack wakes (`pack`, a group action; entry 9 of the full roster's default night order, with Werewolf, Stalking Horse, Glamour, Moon-Thief, Tracker, Eavesdropper, Biter, Mirage, Grey Herder, Keen-Eye, Pale Foal); and Sire a Werewolf (`sire`; entry 21 of the full roster's default night order).
  - *Meet the pack* (automatic): learns which other seats were DEALT a card tagged "pack" (journal label "The pack"); then learns the roles DEALT to the centre (not where, not what is there now), per the Den Census rule.
  - *Alone: scent a player* (OPTIONAL (may be declined)): only if no other player was dealt a "pack" card; chooses another player's card; sees only the team of the chosen card.
  - *Give a player the centre's Werewolf card* (MANDATORY): chooses another player's card; swaps the chosen card with a Werewolf card lying in the centre right now (one at random if there are several; nothing happens if there is none); the deal always leaves one there.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **One Night Ultimate Werewolf name:** Alpha Wolf. The Werewolf it gives away is one of the ordinary centre cards, not an extra one.
- **Card text:** You are a Werewolf. You wake with the pack: you learn which other players were dealt pack cards and, by the table's Den Census, which roles were dealt to the centre (not where). If you are the only pack card dealt to a player, you may also learn which team one player's card is on. Then you must swap another player's card with a Werewolf card from the centre; they are not told. With a Sire in the deck, at least one Werewolf card is always dealt to the centre.

### Keen-Eye (`keeneye`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** A Werewolf who may see a player's card.
- **Team:** Werewolf team. **Counts as a Werewolf:** yes. **Pack:** wakes knowing the other pack seats and gets the census. Tags: wolf, pack. Copies allowed: up to 12.
- **Night:** performs The pack wakes (`pack`, a group action; entry 9 of the full roster's default night order, with Werewolf, Stalking Horse, Glamour, Moon-Thief, Tracker, Eavesdropper, Biter, Mirage, Grey Herder, Sire, Pale Foal); and Pry into a card (`pry`; entry 26 of the full roster's default night order).
  - *Meet the pack* (automatic): learns which other seats were DEALT a card tagged "pack" (journal label "The pack"); then learns the roles DEALT to the centre (not where, not what is there now), per the Den Census rule.
  - *Alone: scent a player* (OPTIONAL (may be declined)): only if no other player was dealt a "pack" card; chooses another player's card; sees only the team of the chosen card.
  - *Look at a player's card?* (OPTIONAL (may be declined)): chooses another player's card; sees the role of the chosen card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **One Night Ultimate Werewolf name:** Mystic Wolf.
- **Card text:** You are a Werewolf. You wake with the pack: you learn which other players were dealt pack cards and, by the table's Den Census, which roles were dealt to the centre (not where). If you are the only pack card dealt to a player, you may also learn which team one player's card is on. Then you may look at another player's card.

### Sleeper (`sleeper`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** The pack knows it. It knows nobody.
- **Team:** Werewolf team. **Counts as a Werewolf:** yes. **Pack:** the pack learns its seat, but it does not wake with them. Tags: wolf, pack. Copies allowed: up to 12.
- **Night:** no night action.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **One Night Ultimate Werewolf name:** Dream Wolf.
- **Card text:** You are a Werewolf, but you sleep through the night. The pack learns that you are one of them; you do not learn who they are.

### Blinkered Sage (`blinkered`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Not a Werewolf. Blind, passes as Sage.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 10 of the full roster's default night order, with Whisperer, Forger, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Fogbank, Counterfeiter, Hush, Moonsage, Pale Herald, Stray Herder, Horse Thief, Stray Outrider).
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
- **A look at this card shows:** a Sage (it passes for its original), except to Werewolf-team looks.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You are a wolf ally: on the Werewolf team, but not a Werewolf. At night you learn which players were dealt Werewolf cards; they are not told about you. You look like a Sage but read no card: every look at your card shows a Sage, except the Werewolf team's. Eliminating this card's holder counts for neither side (but if no player holds a Werewolf card, everyone on the Werewolf team counts as a Werewolf).

### Pale Foal (`palefoal`)

- **Library:** primary (shown first when building a deck). **In one line:** A Werewolf that looks like a Foal.
- **Team:** Werewolf team. **Counts as a Werewolf:** yes. **Pack:** wakes knowing the other pack seats and gets the census. Tags: wolf, pack. Copies allowed: up to 12.
- **Night:** performs The pack wakes (`pack`, a group action; entry 9 of the full roster's default night order, with Werewolf, Stalking Horse, Glamour, Moon-Thief, Tracker, Eavesdropper, Biter, Mirage, Grey Herder, Sire, Keen-Eye); and The lone wolf's scent (Pale Foal) (`scent-palefoal`; entry 13 of the full roster's default night order).
  - *Meet the pack* (automatic): learns which other seats were DEALT a card tagged "pack" (journal label "The pack"); then learns the roles DEALT to the centre (not where, not what is there now), per the Den Census rule.
  - *Alone: scent a player* (OPTIONAL (may be declined)): only if no other player was dealt a "pack" card; chooses another player's card; sees only the team of the chosen card.
- **A look at this card shows:** a Foal (it passes for its original), except to Werewolf-team looks.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You are a Werewolf. You wake with the pack: you learn which other players were dealt pack cards and, by the table's Den Census, which roles were dealt to the centre (not where). If you are the only pack card dealt to a player, you may also learn which team one player's card is on. Every look at your card shows a Foal, except the Werewolf team's.

## Centaur team

### Sage (`sage`)

- **Library:** primary (shown first when building a deck). **In one line:** Looks at another player's card.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: seer, scout. Copies allowed: up to 12.
- **Night:** performs Read a card (`read`; entry 23 of the full roster's default night order).
  - *Read a player's card* (MANDATORY): chooses another player's card; sees the role of the chosen card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** Look at one other player's card.

### Apprentice Sage (`apprentice`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Reads a card if the Sage is away.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: seer, scout. Copies allowed: up to 12.
- **Night:** performs Read in the Sage's place (`apprentice`; entry 28 of the full roster's default night order).
  - *Learn whether a Sage was dealt* (automatic): learns whether another player was DEALT a Sage or a card that passes for one (yes or no, never where).
  - *Read a player's card* (MANDATORY): only if no other player was dealt a Sage or a card that passes for one; chooses another player's card; sees the role of the chosen card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** At night you learn whether another player was dealt a Sage, or a card that passes for one. If not, look at one other player's card.

### Foal (`centaur`)

- **Library:** primary (shown first when building a deck). **In one line:** Looks at one centre card.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: scout. Copies allowed: up to 12.
- **Night:** performs Look at the centre (`glance`; entry 32 of the full roster's default night order).
  - *Look at a centre card* (MANDATORY): chooses a centre card; sees the role of the chosen card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **One Night Ultimate Werewolf name:** Apprentice Seer.
- **Card text:** Look at one centre card.

### Herald (`herald`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Announces a role in two centre cards.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: seer, scout. Copies allowed: up to 12.
- **Night:** performs Proclaim (`proclaim`; entry 36 of the full roster's default night order).
  - *Proclaim two centre cards* (MANDATORY): chooses 2 different cards (each a centre card); publishes to everyone "at least one of these two centre cards is a <role>", the role being what one of the two (chosen at random) shows right now; at dawn, without saying who proclaimed, indistinguishable from a Forger's.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** Choose two centre cards. At dawn everyone is told that at least one of them is a certain role: the role of one of the two, picked at random. Nobody is told who proclaimed it, and a Forger's proclamation looks the same.

### Notary (`notary`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Reads two cards, may post a report.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: seer, scout. Copies allowed: up to 12.
- **Night:** performs Read two cards (`attest`; entry 31 of the full roster's default night order).
  - *Read two players' cards* (MANDATORY): chooses 2 different cards (each another player's card); sees the role of the chosen cards.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** once, the player DEALT it posts a sealed report the game composes from its night look, "at least one of <A>'s and <B>'s cards was a <role>", with no name on it (chat_sendReport).
- **Win:** with the Centaur team.
- **Card text:** Look at two other players' cards. Once by day you may post a sealed report: "at night, at least one of <A>'s and <B>'s cards was a <role>", naming one of the roles you saw. It does not carry your name, and a forged one looks the same.

### Turncoat (`turncoat`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Joins the first foe it looks at.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: scout. Copies allowed: up to 12.
- **Night:** performs Look for a side (`turn`; entry 29 of the full roster's default night order).
  - *Look at a player's card* (MANDATORY): chooses another player's card; sees the role of the chosen card; then if the card just seen showed a character not on the Centaur team, becomes a PASSIVE copy of the role shown (its team, Werewolf or not, win rule and vote powers; it wakes with that role's group actions still to come tonight but performs no action of its own and gets no chat or day power).
  - *Look at a second card?* (OPTIONAL (may be declined)): only if it has not already become a copy tonight; chooses another player's card; sees the role of the chosen card; then if the card just seen showed a character not on the Centaur team, becomes a PASSIVE copy of the role shown (its team, Werewolf or not, win rule and vote powers; it wakes with that role's group actions still to come tonight but performs no action of its own and gets no chat or day power).
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **One Night Ultimate Werewolf name:** Paranormal Investigator.
- **Card text:** Look at another player's card. If it is not a Centaur-team card, you become it: its team, its win rule and its vote, but none of its own actions or powers. If it is, you may look at a second card, with the same rule. You become what you are shown, even if it is a disguise. If its group wakes later tonight, you wake with it. If your card moves, the change moves with it.

### Rustler (`rustler`)

- **Library:** primary (shown first when building a deck). **In one line:** Peeks at a card, may trade for it.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: scout. Copies allowed: up to 12.
- **Night:** performs Peek and trade (`rustle`; entry 40 of the full roster's default night order).
  - *Peek at a player's card* (MANDATORY): chooses another player's card; sees the role of the chosen card.
  - *Trade cards with them?* (OPTIONAL (may be declined)): swaps their own card with it.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** Look at one other player's card. You may then swap your card with it and join its team.

### Farrier (`farrier`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Sees a centre card, may swap it in.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: scout. Copies allowed: up to 12.
- **Night:** performs Shoe a horse (`shoe`; entry 47 of the full roster's default night order).
  - *Peek at a centre card* (MANDATORY): chooses a centre card; sees the role of the chosen card.
  - *Give that card to…* (OPTIONAL (may be declined)): chooses your own card or the card of the player clockwise of you; swaps the two cards.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** Look at one centre card. You may then swap it with your own card or with the card of the next player clockwise.

### Cutpurse (`cutpurse`)

- **Library:** primary (shown first when building a deck). **In one line:** May swap with a player, then looks.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: scout. Copies allowed: up to 12.
- **Night:** performs Cut a purse (`steal`; entry 42 of the full roster's default night order).
  - *Swap with a player?* (OPTIONAL (may be declined)): chooses another player's card; swaps their own card with it; then sees the role of their own (new) card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **One Night Ultimate Werewolf name:** Robber.
- **Card text:** You may swap cards with another player. If you do, look at your new card: you are now on its team. They are not told.

### Pickpocket (`pickpocket`)

- **Library:** primary (shown first when building a deck). **In one line:** Must swap blind with a player.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs Pick a pocket (`lift`; entry 43 of the full roster's default night order).
  - *Swap blind with a player* (MANDATORY): chooses another player's card; swaps their own card with it.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** You must swap cards with another player, without looking. You are now on your new card's team.

### Stablemate (`stablemate`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Swaps blind with a neighbour.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs Jostle a neighbour (`jostle`; entry 44 of the full roster's default night order).
  - *Swap blind with a neighbour* (MANDATORY): chooses the card of the player counter-clockwise of you or the card of the player clockwise of you; swaps their own card with it.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** You must swap cards with the player on your left or right, without looking. You are now on your new card's team.

### Nomad (`nomad`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Swaps blind with a centre card.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs Wander off (`wander`; entry 46 of the full roster's default night order).
  - *Swap blind with a centre card* (MANDATORY): chooses a centre card; swaps their own card with it.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **One Night Ultimate Werewolf name:** Drunk.
- **Card text:** You must swap your card with a centre card, without looking. You are now on your new card's team.

### Ostler (`ostler`)

- **Library:** primary (shown first when building a deck). **In one line:** May see and give out a centre card.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: scout. Copies allowed: up to 12.
- **Night:** performs Stable a horse (`stable`; entry 48 of the full roster's default night order).
  - *Peek at a centre card?* (OPTIONAL (may be declined)): chooses a centre card; sees the role of the chosen card.
  - *Give that card to…* (MANDATORY): only if the step before was done; chooses your own card or another player's card; swaps the two cards.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **One Night Ultimate Werewolf name:** Witch.
- **Card text:** You may look at one centre card. If you do, you must swap it with a player's card: your own or anyone's. Another player is not told.

### Drifter (`drifter`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Swaps with a centre card, then looks.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: scout. Copies allowed: up to 12.
- **Night:** performs Drift to the centre (`drift`; entry 45 of the full roster's default night order).
  - *Swap with a centre card* (MANDATORY): chooses a centre card; swaps their own card with it; then sees the role of their own (new) card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** You must swap your card with a centre card, then you look at your new card and join its team.

### Herder (`herder`)

- **Library:** primary (shown first when building a deck). **In one line:** Counts the wolves in the centre.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: seer, scout. Copies allowed: up to 12.
- **Night:** performs Count the strays (`count`; entry 55 of the full roster's default night order).
  - *Count the strays* (automatic): learns how many cards tagged "wolf" lie in the centre right now (the truth: never distorted).
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** After the cards have moved, you learn how many Werewolf cards are in the centre, not which. Disguises do not fool you.

### Outrider (`outrider`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Counts the wolf team beside them.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: seer, scout. Copies allowed: up to 12.
- **Night:** performs Count the flanks (`flank`; entry 64 of the full roster's default night order).
  - *Count the Werewolf team beside you* (automatic): learns how many of their two neighbours are on the Werewolf team right now (0, 1 or 2, never which): the team each actually plays for (the card held now, a copy, a bite); never distorted (journal label "Neighbours on the Werewolf team").
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** At the end of the night you learn how many of your two neighbours are on the Werewolf team, not which. Disguises do not fool you, and a bitten player counts.

### Latecomer (`latecomer`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Swaps blind with a player, late.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs Arrive late (`lateswap`; entry 60 of the full roster's default night order).
  - *Swap blind with a player* (MANDATORY): chooses another player's card; swaps their own card with it.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** Late in the night, you must swap cards with another player, without looking. You are now on your new card's team.

### Stalwart (`stalwart`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Cannot be eliminated.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** no night action.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** whoever holds it cannot be eliminated, however many votes they get; if nobody else has the most votes, the next most voted (at least 2) fall instead.
- **Win:** with the Centaur team.
- **One Night Ultimate Werewolf name:** Prince.
- **Card text:** Whoever holds this card at the vote cannot be eliminated. Anyone tied with them still falls; if they alone have the most votes, whoever has the next most (at least 2) falls instead.

### Bellwether (`bellwether`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Breaks a tie with their vote.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** no night action.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** if the vote ties for the most and the holder voted for one of the tied seats, only that seat is eliminated (before the Blood Price; a protection still applies).
- **Win:** with the Centaur team.
- **Card text:** If the vote ties for the most and whoever holds this card voted for one of the tied players, only that player is eliminated.

### Wrangler (`wrangler`)

- **Library:** primary (shown first when building a deck). **In one line:** May swap two other players' cards, blind.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs Wrangle two cards (`wrangle`; entry 49 of the full roster's default night order).
  - *Swap two players' cards, blind?* (OPTIONAL (may be declined)): chooses 2 different cards (each another player's card); swaps the two cards.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **One Night Ultimate Werewolf name:** Troublemaker.
- **Card text:** You may swap the cards of two other players, without looking. They are not told.

### Matchmaker (`matchmaker`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Sees a card, may swap it with another's.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: scout. Copies allowed: up to 12.
- **Night:** performs Make a match (`matchmake`; entry 52 of the full roster's default night order).
  - *Look at a player's card* (MANDATORY): chooses another player's card; sees the role of the chosen card.
  - *Swap it with another player's card?* (OPTIONAL (may be declined)): chooses another player's card; swaps the two cards.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** Look at one other player's card. You may then swap it with a third player's card, without looking at that one. Neither is told.

### Sentry (`sentry`)

- **Library:** primary (shown first when building a deck). **In one line:** Learns if nearby cards were moved.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: scout. Copies allowed: up to 12.
- **Night:** performs Check the watch (`watch`; entry 61 of the full roster's default night order).
  - *Check the watch* (automatic): learns, for their own seat and each neighbour, whether that card has been moved so far tonight (not by whom, not to where, not what it is).
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** Near the end of the night you learn which cards were moved tonight, among your own and your two neighbours'.

### Chiron (`chiron`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Their vote counts twice.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** no night action.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** the holder's vote counts 2 times.
- **Win:** with the Centaur team.
- **Card text:** The vote of whoever holds this card counts twice.

### Signet (`signet`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** May post one sealed message.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** no night action.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** once, the player DEALT it posts a free-text message sealed "the Signet", with no name on it (chat_sendSigned).
- **Win:** with the Centaur team.
- **Card text:** Once by day you may post a message sealed "the Signet". It does not carry your name, and a forged one looks the same.

### Gleaner (`gleaner`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Becomes a role from the centre.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs Glean a role (`glean`; entry 1 of the full roster's default night order).
  - *Take a role from the centre* (MANDATORY): chooses a centre card; sees the role of the chosen card; then becomes a copy of that card for the rest of the game (the card as dealt, never a distortion): team, Werewolf or not, win rule, vote/chat/day powers, and its night action, performed right after that card's own entry in the night order; a copy of another copier's card has no night action.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **One Night Ultimate Werewolf name:** Copycat.
- **Card text:** You wake first. Look at one centre card. You become a copy of it for the rest of the game: its team, its win rule and its powers. You then act in its turn, and learn what it would learn. You always see the true role, even through a disguise. Copying a copier gives you what it became; if it became nothing, you stay a Centaur. The pack is not told about you. A look at your card still shows your own role, and if your card moves, the copy moves with it.

### Echo (`echo`)

- **Library:** primary (shown first when building a deck). **In one line:** Becomes another player's role.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs Echo a role (`echo`; entry 2 of the full roster's default night order).
  - *Take a role from a player* (MANDATORY): chooses another player's card; sees the role of the chosen card; then becomes a copy of that card for the rest of the game (the card as dealt, never a distortion): team, Werewolf or not, win rule, vote/chat/day powers, and its night action, performed right after that card's own entry in the night order; a copy of another copier's card has no night action.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **One Night Ultimate Werewolf name:** Doppelgänger. It acts in the copied role's own turn, not at once.
- **Card text:** You wake first. Look at another player's card. You become a copy of it for the rest of the game: its team, its win rule and its powers. You then act in its turn, and learn what it would learn. You always see the true role, even through a disguise. Copying a copier gives you what it became; if it became nothing, you stay a Centaur. The pack is not told about you. A look at your card still shows your own role, and if your card moves, the copy moves with it.

### Yokemate (`yokemate`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Yokemates know each other.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: yoke, scout. Copies allowed: up to 12.
- **Night:** performs The yokemates meet (`yoke`, a group action; entry 11 of the full roster's default night order).
  - *Meet your yokemates* (automatic): learns which other seats were DEALT a card tagged "yoke" (journal label "Fellow Yokemates").
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **One Night Ultimate Werewolf name:** Mason.
- **Card text:** You learn which other players were dealt a Yokemate, if any.

### Stargazer (`stargazer`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Sees a player's card or two centre cards.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: seer, scout. Copies allowed: up to 12.
- **Night:** performs Read the stars (`stargaze`; entry 27 of the full roster's default night order).
  - *Look at a player's card* (OPTIONAL (may be declined)): chooses another player's card; sees the role of the chosen card.
  - *Or look at two centre cards* (MANDATORY): only if the step before was declined; chooses 2 different cards (each a centre card); sees the role of the chosen cards.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **One Night Ultimate Werewolf name:** Seer.
- **Card text:** Look at another player's card, or at two centre cards.

### Dewreader (`dewreader`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Learns who looked at or moved cards.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: seer, scout. Copies allowed: up to 12.
- **Night:** performs Read the dew (`dew`; entry 69 of the full roster's default night order).
  - *Read the dew* (automatic): learns which other seats looked at or moved a card so far tonight: seat numbers only (journal label "Players who looked at or moved a card").
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **One Night Ultimate Werewolf name:** Aura Seer.
- **Card text:** At the end of the night, you learn which other players looked at a card or moved one tonight: who, not what they did.

### Brumby (`brumby`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** May swap any two players' cards, blind.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs Bolt through the herd (`bolt`; entry 51 of the full roster's default night order).
  - *Swap any two players' cards, blind* (OPTIONAL (may be declined)): chooses 2 different cards (each your own card or another player's card); swaps the two cards.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **One Night Ultimate Werewolf name:** Gremlin.
- **Card text:** You may swap any two players' cards, your own included, without looking. They are not told. If you move your own card, you are now on your new card's team.

### Night Mare (`nightmare`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Sees its own card at night's end.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: scout. Copies allowed: up to 12.
- **Night:** performs Start awake (`wake`; entry 66 of the full roster's default night order).
  - *Look at your own card* (automatic): sees the role of their own (new) card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **One Night Ultimate Werewolf name:** Insomniac.
- **Card text:** At the end of the night, you look at your own card, which may have changed. You are on its team.

### Day Mare (`daymare`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** By day, compares two players' teams.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: seer, scout. Copies allowed: up to 12.
- **Night:** no night action.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** once, during discussion, the player DEALT it may learn whether two other players' cards are on the same team at that moment; nobody is told (day_compare). A card that passes for another counts as what it looks like.
- **Win:** with the Centaur team.
- **Card text:** Once during the discussion, choose two other players. You learn whether their cards are on the same team, but not which.

### Groom (`groom`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Sees the seers' cards at night's end.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: scout. Copies allowed: up to 12.
- **Night:** performs Tend to the seers (`tend`; entry 67 of the full roster's default night order).
  - *Look at the seers' cards* (automatic): sees the card, as it is now, of every other player who was DEALT one of Stargazer, Sage, Apprentice Sage, Foal or a card that passes for one; none if nobody was.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **One Night Ultimate Werewolf name:** Beholder.
- **Card text:** At the end of the night, you look at the card of every other player who was dealt a Stargazer, a Sage, an Apprentice Sage or a Foal, or a card that passes for one. You see each card as it is then.

### Torchbearer (`torchbearer`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Reveals a Centaur's card to everyone.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: seer, scout. Copies allowed: up to 12.
- **Night:** performs Hold up a torch (`unmask`; entry 68 of the full roster's default night order).
  - *Look at a player's card?* (OPTIONAL (may be declined)): chooses another player's card; sees the role of the chosen card; then if the card just seen showed a Centaur-team role, everyone is shown that role at that seat at dawn (as the actor saw it: a disguise or a twin fools it too), not who revealed it.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **One Night Ultimate Werewolf name:** Revealer.
- **Card text:** At the end of the night, you may look at another player's card. If you see a Centaur-team card, everyone is shown it at dawn; otherwise only you know. A disguise fools you, and so everyone.

### Yearling (`yearling`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Has no power at all.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** no night action.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **One Night Ultimate Werewolf name:** Villager.
- **Card text:** You have no power. Find the Werewolves by talking, and vote.

### Mule (`mule`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** If eliminated, takes their target too.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** no night action.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** if the holder is eliminated, their vote target is too (and if that target is a Werewolf, the holder's own fall does not count towards the Blood Price).
- **Win:** with the Centaur team.
- **One Night Ultimate Werewolf name:** Hunter.
- **Card text:** If whoever holds this card is eliminated, the player they voted for is eliminated too. If that player is a Werewolf, the Mule's own fall does not count towards the Blood Price.

### Warder (`warder`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Whoever they vote for is safe.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** no night action.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** the holder's vote target cannot be eliminated; if that leaves nobody with the most votes to fall, the next most voted (at least 2) fall instead.
- **Win:** with the Centaur team.
- **One Night Ultimate Werewolf name:** Bodyguard.
- **Card text:** The player that this card's holder votes for cannot be eliminated. If that player has the most votes, whoever has the next most (at least 2) falls instead.

### Moonstruck (`moonstruck`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** A Werewolf's vote makes it a Werewolf.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** no night action.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** if a player holding a Werewolf card votes for the holder, this card becomes a Werewolf before anything is counted.
- **Win:** with the Centaur team.
- **One Night Ultimate Werewolf name:** Cursed.
- **Card text:** If any player holding a Werewolf card votes for whoever holds this card, it becomes a Werewolf before the votes are counted: its holder is on the Werewolf team, and counts as a Werewolf if eliminated. Otherwise it stays a Centaur-team card.

### Drover (`drover`)

- **Library:** primary (shown first when building a deck). **In one line:** Centaur who shuffles three cards, unseen.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs Stampede (Drover) (`stampede-drover`; entry 54 of the full roster's default night order). A shadow twin of the Spooker.
  - *Stampede three cards* (MANDATORY): chooses 3 different cards (each another player's card or a centre card); moves the chosen cards one place along (first to second's place, second to third's, third to first's), seeing none of them.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** At night you do exactly what the Spooker does: choose three cards other than your own, from players or the centre. The first moves to the second's place, the second to the third's and the third to the first's. You see none of them. You are on the Centaur team.

### Show Pony (`showpony`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Counts the players who looked at it.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: seer, scout. Copies allowed: up to 12.
- **Night:** performs Count the glances (`preen`; entry 70 of the full roster's default night order).
  - *Count the glances* (automatic): learns how many other players have looked so far tonight at the card in front of them, whichever card that was then (the lone wolf's scent counts, the Assayer's comparison does not): a number, never who (journal label "Players who looked at your card").
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** At the end of the night, you learn how many other players looked at the card in front of you tonight.

### Assayer (`assayer`)

- **Library:** primary (shown first when building a deck). **In one line:** Learns if two players share a team.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: seer, scout. Copies allowed: up to 12.
- **Night:** performs Weigh two players (`compare`; entry 30 of the full roster's default night order).
  - *Compare two players' teams* (MANDATORY): chooses 2 different cards (each another player's card); learns whether the two cards are on the same team, by the role each shows to them (disguises fool it): yes or no, never which team.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** Choose two other players. You learn whether their cards are on the same team, but not which. A disguised card counts as what it looks like.

### Scapegoat (`scapegoat`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Falls without a Blood Price.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** no night action.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** its holder's elimination never counts against the Centaurs under the Blood Price.
- **Win:** with the Centaur team.
- **Card text:** Eliminating whoever holds this card never counts against the Centaurs under the Blood Price. They still need a Werewolf to fall.

### Picket (`picket`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Counts nearby cards that moved.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: scout. Copies allowed: up to 12.
- **Night:** performs Count what moved (`picket`; entry 62 of the full roster's default night order).
  - *Count what moved* (automatic): learns how many cards, among their own and their two neighbours', have been moved so far tonight (never which).
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** Near the end of the night you learn how many cards were moved tonight among your own and your two neighbours', but not which.

## Pyre

### Phoenix (`phoenix`)

- **Library:** primary (shown first when building a deck). **In one line:** If eliminated, the Pyre wins.
- **Team:** Pyre. **Counts as a Werewolf:** no. Tags: phoenix. Copies allowed: up to 12.
- **Night:** performs Know your kin (`kin`; entry 4 of the full roster's default night order).
  - *Know your kin* (automatic): learns which other seats were DEALT a card tagged "kindler" (journal label "Your Kindlers").
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Pyre: every Pyre card's holder wins when a player holding a Phoenix card is eliminated (see section 5; the Kindler hunt, 4b, applies when nobody is on the Werewolf team).
- **One Night Ultimate Werewolf name:** Tanner.
- **Card text:** The Pyre wins if whoever holds this card is eliminated. The Kindlers know who was dealt it, but you do not know them (unless the table's "Phoenix knows its kin" rule is on).

### Kindler (`kindler`)

- **Library:** primary (shown first when building a deck). **In one line:** Knows the Phoenix. Wins if it burns.
- **Team:** Pyre. **Counts as a Werewolf:** no. Tags: kindler. Copies allowed: up to 12.
- **Night:** performs The brood gathers (`brood`, a group action; entry 3 of the full roster's default night order, with Lure, False Witness, Ember-Carrier, Heavy Hand, Heir, Brander, Stoker).
  - *The brood gathers* (automatic): learns which other seats were DEALT a card tagged "phoenix" (journal label "The Phoenix (as dealt)"); then learns which other seats were DEALT a card tagged "kindler" (journal label "Fellow Kindlers").
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Pyre: every Pyre card's holder wins when a player holding a Phoenix card is eliminated (see section 5; the Kindler hunt, 4b, applies when nobody is on the Werewolf team).
- **Card text:** You are a Kindler. At night you learn who was dealt the Phoenix and who the other Kindlers are. The Pyre wins if a player holding a Phoenix is eliminated. If no player holds one, it wins if a Kindler falls instead. Beware the Kindler hunt: with nobody on the Werewolf team, the Centaurs win if a Kindler falls and no Phoenix burns.

### Lure (`lure`)

- **Library:** primary (shown first when building a deck). **In one line:** Kindler who disguises one card.
- **Team:** Pyre. **Counts as a Werewolf:** no. Tags: kindler. Copies allowed: up to 12.
- **Night:** performs The brood gathers (`brood`, a group action; entry 3 of the full roster's default night order, with Kindler, False Witness, Ember-Carrier, Heavy Hand, Heir, Brander, Stoker); and Dress a card for the pyre (`lure`; entry 5 of the full roster's default night order).
  - *The brood gathers* (automatic): learns which other seats were DEALT a card tagged "phoenix" (journal label "The Phoenix (as dealt)"); then learns which other seats were DEALT a card tagged "kindler" (journal label "Fellow Kindlers").
  - *Follow the ember* (automatic): learns which seats the swaps made so far tonight at the "carry" step exchanged: seat numbers only, never the cards (journal label "Seats the ember swapped").
  - *Dress a card for the pyre* (MANDATORY): chooses your own card or another player's card or a centre card; names any role in the deck; distorts the chosen card: until dawn every look at it (except Werewolf-team looks) shows the role they name; it travels with the card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Pyre: every Pyre card's holder wins when a player holding a Phoenix card is eliminated (see section 5; the Kindler hunt, 4b, applies when nobody is on the Werewolf team).
- **Card text:** You are a Kindler. At night you learn who was dealt the Phoenix and who the other Kindlers are. The Pyre wins if a player holding a Phoenix is eliminated. If no player holds one, it wins if a Kindler falls instead. Beware the Kindler hunt: with nobody on the Werewolf team, the Centaurs win if a Kindler falls and no Phoenix burns. You also choose any card and any role in the deck: until dawn every look at that card shows that role, wherever it moves (the Werewolf team sees the truth). If the table's "The Lure follows the ember" rule is on, you act after the Ember-Carrier and see which two seats it swapped.

### False Witness (`falsewitness`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Kindler who may forge a sealed message.
- **Team:** Pyre. **Counts as a Werewolf:** no. Tags: kindler. Copies allowed: up to 12.
- **Night:** performs The brood gathers (`brood`, a group action; entry 3 of the full roster's default night order, with Kindler, Lure, Ember-Carrier, Heavy Hand, Heir, Brander, Stoker).
  - *The brood gathers* (automatic): learns which other seats were DEALT a card tagged "phoenix" (journal label "The Phoenix (as dealt)"); then learns which other seats were DEALT a card tagged "kindler" (journal label "Fellow Kindlers").
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** once, the player DEALT it posts a forged Signet or Notary seal, identical to a real one until the end (chat_forgeSeal).
- **Win:** with the Pyre: every Pyre card's holder wins when a player holding a Phoenix card is eliminated (see section 5; the Kindler hunt, 4b, applies when nobody is on the Werewolf team).
- **Card text:** You are a Kindler. At night you learn who was dealt the Phoenix and who the other Kindlers are. The Pyre wins if a player holding a Phoenix is eliminated. If no player holds one, it wins if a Kindler falls instead. Beware the Kindler hunt: with nobody on the Werewolf team, the Centaurs win if a Kindler falls and no Phoenix burns. Once by day you may post one sealed message as a role in the deck that seals: free text as the Signet, or as the Notary "at night, at least one of <A>'s and <B>'s cards was a <role>". It looks exactly like a real one.

### Ember-Carrier (`embercarrier`)

- **Library:** primary (shown first when building a deck). **In one line:** Kindler who swaps two players' cards.
- **Team:** Pyre. **Counts as a Werewolf:** no. Tags: kindler. Copies allowed: up to 12.
- **Night:** performs The brood gathers (`brood`, a group action; entry 3 of the full roster's default night order, with Kindler, Lure, False Witness, Heavy Hand, Heir, Brander, Stoker); and Carry the ember (`carry`; entry 8 of the full roster's default night order).
  - *The brood gathers* (automatic): learns which other seats were DEALT a card tagged "phoenix" (journal label "The Phoenix (as dealt)"); then learns which other seats were DEALT a card tagged "kindler" (journal label "Fellow Kindlers").
  - *Carry the ember* (MANDATORY): chooses 2 different cards (each another player's card); swaps the two cards.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Pyre: every Pyre card's holder wins when a player holding a Phoenix card is eliminated (see section 5; the Kindler hunt, 4b, applies when nobody is on the Werewolf team).
- **Card text:** You are a Kindler. At night you learn who was dealt the Phoenix and who the other Kindlers are. The Pyre wins if a player holding a Phoenix is eliminated. If no player holds one, it wins if a Kindler falls instead. Beware the Kindler hunt: with nobody on the Werewolf team, the Centaurs win if a Kindler falls and no Phoenix burns. You must also swap the cards of two other players, without looking. Nobody is told.

### Heavy Hand (`heavyhand`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Kindler whose vote counts twice.
- **Team:** Pyre. **Counts as a Werewolf:** no. Tags: kindler. Copies allowed: up to 12.
- **Night:** performs The brood gathers (`brood`, a group action; entry 3 of the full roster's default night order, with Kindler, Lure, False Witness, Ember-Carrier, Heir, Brander, Stoker).
  - *The brood gathers* (automatic): learns which other seats were DEALT a card tagged "phoenix" (journal label "The Phoenix (as dealt)"); then learns which other seats were DEALT a card tagged "kindler" (journal label "Fellow Kindlers").
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** the holder's vote counts 2 times.
- **Win:** with the Pyre: every Pyre card's holder wins when a player holding a Phoenix card is eliminated (see section 5; the Kindler hunt, 4b, applies when nobody is on the Werewolf team).
- **Card text:** You are a Kindler. At night you learn who was dealt the Phoenix and who the other Kindlers are. The Pyre wins if a player holding a Phoenix is eliminated. If no player holds one, it wins if a Kindler falls instead. Beware the Kindler hunt: with nobody on the Werewolf team, the Centaurs win if a Kindler falls and no Phoenix burns. The vote of whoever holds this card counts twice.

### Heir (`heir`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Kindler who becomes the Phoenix if none.
- **Team:** Pyre. **Counts as a Werewolf:** no. Tags: kindler. Copies allowed: up to 12.
- **Night:** performs The brood gathers (`brood`, a group action; entry 3 of the full roster's default night order, with Kindler, Lure, False Witness, Ember-Carrier, Heavy Hand, Brander, Stoker).
  - *The brood gathers* (automatic): learns which other seats were DEALT a card tagged "phoenix" (journal label "The Phoenix (as dealt)"); then learns which other seats were DEALT a card tagged "kindler" (journal label "Fellow Kindlers").
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Pyre: every Pyre card's holder wins when a player holding a Phoenix card is eliminated (see section 5; the Kindler hunt, 4b, applies when nobody is on the Werewolf team); if the deck's Phoenix is not held by any player at dawn, this card becomes a Phoenix (its holder is told).
- **One Night Ultimate Werewolf name:** Apprentice Tanner.
- **Card text:** You are a Kindler. At night you learn who was dealt the Phoenix and who the other Kindlers are. The Pyre wins if a player holding a Phoenix is eliminated. If no player holds one, it wins if a Kindler falls instead. Beware the Kindler hunt: with nobody on the Werewolf team, the Centaurs win if a Kindler falls and no Phoenix burns. If no player holds a Phoenix at dawn, this card becomes one, and its holder is told.

### Brander (`brander`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Kindler who brands a card as a Werewolf.
- **Team:** Pyre. **Counts as a Werewolf:** no. Tags: kindler. Copies allowed: up to 12.
- **Night:** performs The brood gathers (`brood`, a group action; entry 3 of the full roster's default night order, with Kindler, Lure, False Witness, Ember-Carrier, Heavy Hand, Heir, Stoker); and Brand a card (`brand`; entry 6 of the full roster's default night order).
  - *The brood gathers* (automatic): learns which other seats were DEALT a card tagged "phoenix" (journal label "The Phoenix (as dealt)"); then learns which other seats were DEALT a card tagged "kindler" (journal label "Fellow Kindlers").
  - *Brand a card as a Werewolf* (MANDATORY): chooses your own card or another player's card or a centre card; distorts the chosen card: until dawn every look at it (except Werewolf-team looks) shows a Werewolf; it travels with the card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Pyre: every Pyre card's holder wins when a player holding a Phoenix card is eliminated (see section 5; the Kindler hunt, 4b, applies when nobody is on the Werewolf team).
- **Card text:** You are a Kindler. At night you learn who was dealt the Phoenix and who the other Kindlers are. The Pyre wins if a player holding a Phoenix is eliminated. If no player holds one, it wins if a Kindler falls instead. Beware the Kindler hunt: with nobody on the Werewolf team, the Centaurs win if a Kindler falls and no Phoenix burns. You also choose any card: until dawn it looks like a Werewolf, wherever it moves (the Werewolf team sees the truth).

### Stoker (`stoker`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Kindler who gives a player the Phoenix.
- **Team:** Pyre. **Counts as a Werewolf:** no. Tags: kindler. Copies allowed: up to 12.
- **Night:** performs The brood gathers (`brood`, a group action; entry 3 of the full roster's default night order, with Kindler, Lure, False Witness, Ember-Carrier, Heavy Hand, Heir, Brander); and Stoke the fire (`stoke`; entry 7 of the full roster's default night order).
  - *The brood gathers* (automatic): learns which other seats were DEALT a card tagged "phoenix" (journal label "The Phoenix (as dealt)"); then learns which other seats were DEALT a card tagged "kindler" (journal label "Fellow Kindlers").
  - *Give a player the centre's Phoenix* (MANDATORY): chooses another player's card; swaps the chosen card with a Phoenix card lying in the centre right now (one at random if there are several; nothing happens if there is none).
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Pyre: every Pyre card's holder wins when a player holding a Phoenix card is eliminated (see section 5; the Kindler hunt, 4b, applies when nobody is on the Werewolf team).
- **Card text:** You are a Kindler. At night you learn who was dealt the Phoenix and who the other Kindlers are. The Pyre wins if a player holding a Phoenix is eliminated. If no player holds one, it wins if a Kindler falls instead. Beware the Kindler hunt: with nobody on the Werewolf team, the Centaurs win if a Kindler falls and no Phoenix burns. If a Phoenix lies in the centre, you must swap it with another player's card. They are not told.

### Firefly (`firefly`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Wins if the Phoenix burns. Must find it.
- **Team:** Pyre. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs Look at the centre (Firefly) (`glance-firefly`; entry 34 of the full roster's default night order). A shadow twin of the Foal.
  - *Look at a centre card* (MANDATORY): chooses a centre card; sees the role of the chosen card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Pyre: every Pyre card's holder wins when a player holding a Phoenix card is eliminated (see section 5; the Kindler hunt, 4b, applies when nobody is on the Werewolf team).
- **Card text:** Look at one centre card. The Pyre wins if a player holding a Phoenix is eliminated, but you do not know who that is. You and the Kindlers are not told about each other. For every other rule you are a Kindler.

## Loner (wins alone)

### Cuckoo (`cuckoo`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Eggs a player. Wins if they fall.
- **Team:** Loner (wins alone). **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs Lay the egg (`egg`; entry 22 of the full roster's default night order).
  - *Look at a player's card* (MANDATORY): chooses another player's card; sees the role of the chosen card.
  - *Lay your egg on a player* (MANDATORY): chooses another player's card; lays the egg on the chosen player (bound to THIS card; shown to everyone at dawn, not who laid it).
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** a loner: its holder wins if the seat marked by THIS card is eliminated and the holder is not, alongside whatever team wins (lost if bitten).
- **Card text:** Look at one other player's card, then lay your egg on another player. At dawn everyone sees who has the egg, not who laid it. Whoever holds this card wins if the egg's player is eliminated and they are not, whatever team wins.

### Oxpecker (`oxpecker`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Bonds to a player. Wins with them.
- **Team:** Loner (wins alone). **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs Bond to a player (`bond`; entry 59 of the full roster's default night order).
  - *Bond to a player* (MANDATORY): chooses another player's card; sees the role of the chosen card; then binds this card to the chosen player's seat (your bond, private).
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** a loner: its holder wins exactly when the seat bonded to THIS card wins (after everything else is decided), alongside whatever team wins (lost if bitten).
- **Card text:** Late in the night, look at one other player's card and bond to that player. Whoever holds this card wins exactly when that player wins.

### Old Nag (`oldnag`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Wins if voted out.
- **Team:** Loner (wins alone). **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** no night action.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** a loner: its holder wins if the holder is eliminated (the elimination counts for neither main team and is not a burning), alongside whatever team wins (lost if bitten).
- **Card text:** Whoever holds this card wins if they are eliminated, whatever team wins. The elimination counts for neither side.

### Gadfly (`gadfly`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Wins if voted for, but survives.
- **Team:** Loner (wins alone). **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs Look at the centre (Gadfly) (`glance-gadfly`; entry 35 of the full roster's default night order).
  - *Look at a centre card* (MANDATORY): chooses a centre card; sees the role of the chosen card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** a loner: its holder wins if at least two players vote for the holder and the holder is not eliminated, alongside whatever team wins (lost if bitten).
- **Card text:** Look at one centre card. Whoever holds this card wins if at least two players vote for them and they are not eliminated, whatever team wins.
