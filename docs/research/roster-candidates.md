# Roster candidates and new characters (9 Dec 2026)

Written before any game on these decks. It proposes new characters and candidate rosters for 5 to 10 players, and
registers a prediction for each so that the training gym can score them. Nothing proposed here is implemented: the
"ready" candidates use only cards that exist in `shared/roles.ts`, and the rest wait for the roles they name.

- Machine-readable companion, which the gym imports: [roster-candidates.json](roster-candidates.json).
- Validate it and recompute the deal classes: `npx tsx sim/research/roster-candidates.ts` (rewrites the JSON),
  `--check` (validates only, fails on stale deal classes), `--table` (prints the pre-screen table of section 4).
- The gym's design, where the metrics below are defined: docs/design/gym.md.

## 1. What a good roster is

The owner's definition: a good roster is one where **every team has a substantial win rate in most draws** when only
the daytime discussion is replayed. A draw is the character assignment together with the night's events. Some draws
will heavily favour one team. That is acceptable, but it is an optimisation goal to **reduce the share of draws that
do**. This sharpens the charter's primary target (talk decides within a fixed scenario) into something countable per
roster: how many of the draws it produces are open, and how many are settled before anyone speaks.

The metric definitions, as agreed with the gym design thread and stored in the JSON's `metrics`:

- **draw:** seating + deal + every night decision + the night's random draws; only the day is replayed
- **winShare:** p_t per draw = share of replays whose winners include team t (shared wins count for both, voids for
  nobody); a roster's winShare.t is the mean over natural draws
- **presentTeams:** teams with at least one seat on them at dawn; Centaurs always count
- **lopsided:** one team has p_t >= 0.80
- **live:** every present team has p_t >= 0.20 (two present teams) or >= 0.15 (three); one present team: 0.20 <= p <=
  0.80
- **liveShare:** mean over natural draws of P(live), Dirichlet(0.5) posterior per draw
- **lopsidedShare:** mean over natural draws of P(lopsided)
- **absentShare:** share of deals where a team of the deck has nobody at the table (dealClasses.absentShare: exact, no
  play needed)
- **prediction:** the true value lies in [low, high] with the stated confidence (scored by the gym with a Brier
  score); comparisons have low 0 and no high
Five replays cannot classify one draw reliably, which is why the gym keeps a posterior per draw instead of
thresholding raw counts. "Every present team wins at least 1 replay of 5" is a fair informal reading of "live".

## 2. Where draw-to-draw swings come from

A roster fails the definition when the draw, not the talk, picks the winner. Reading the existing evidence for what
made draws one-sided gives four sources of variance. Each candidate and each new character below is aimed at one or
more of them.

**V1. The centre lottery of team composition.** Three cards lie in the centre, so the teams at the table change from
deal to deal: no Werewolf held, one, or two; the Pyre absent, or present without its Phoenix (the Kindlers then want
one of themselves eliminated). With two wolf cards at 5 players the deal holds no wolf 11% of the time and exactly one
54% of the time. The 6-player session found the wolves near-spectators in its lone-wolf scenarios (2 wins in 38 fixed
replays, overnight-summary.md), and heuristic 20 in log.md records that lone-wolf scenarios starve the wolves. The
same deck is a different game in each class.

**V2. Lumpy information.** The Centaurs' information is mostly one strong read. The Sage either reads a wolf, which
with any corroboration is close to decisive, or reads a Centaur, which is close to nothing; and in 3 deals of 8 at 5
players the Sage is in the centre and there is no read at all. Confirm2's F6 class is the clear case: both wolves held,
Sage and Rustler in the centre, and the wolves won 10 of 15. PY6 S1 (Sage and Moonsage both in the centre) went to the
Pyre 7 times in 10.

**V3. Decisive night interactions.** Some single events of the night settle the day: a true read of the only Werewolf
plus an independent confirmation (hub S3: Centaurs 20 of 20 over four rule variants, heuristic 15); a Lure-dressed
Phoenix read by an honest Sage (8-player F3: Pyre 5-0; two 6-player scenarios at 4 of 5), although confirm2's F8 did
not reproduce that as a sweep; a wolf card moved off a seat that does not know it (heuristic 18, the ember at 6
against 7). Whether such an event happens is a property of the draw.

**V4. Voter arithmetic.** Wins are decided by held cards voting. A side that can force a tie with its own votes wins
under Blood Price (heuristic 13, the parity bloc); with two honest voters among seven the Centaurs cannot form a
majority even when right (heuristic 19); and the Pyre's votes go to the Phoenix, never to a wolf. The deduction-aids
study states it plainly: Centaurs mostly lose because they are outvoted, not because they cannot track who claimed
what (docs/research/results/deduction-aids.md), and P7's ember scenario was wolves 6, Pyre 3, Centaurs 2 of 10. How
many voters each team has is again set by the deal.

## 3. Design principles for draw-robust rosters

1. **Redundancy per function.** If a function matters (a wolf at the table, a read, a Phoenix to burn), the deck
   should make its absence rare: a second card that does the job, or an heir that takes it over. The existing Heir does
   this for the Phoenix; the Gleaner does it for whatever is stranded in the centre.
2. **Many small relational facts over one big absolute one.** A team with several weak sources (a neighbour count, a
   same-team comparison, a movement report) has about the same amount of information in every draw. A team with one
   Sage has all or nothing. Small facts also cannot convict alone, so they feed talk (overnight lesson 1).
3. **Compensators that switch on only in the weak class.** The engine already has the step condition `onlyIfAlone`
   (the lone wolf's scent). A card whose extra power exists only when its team drew badly narrows the gap between
   classes without strengthening the good draws.
4. **Every count and read contestable by a twin.** An uncontestable true number collapses the world space
   (heuristic 6), and a duel is a dilemma only if eliminating either duellist can win (heuristic 15, the Hollow Sage).
5. **No seat whose elimination is a non-event.** Such a seat is a free decoy for whoever wins when nothing happens
   (heuristic 16): wolf-team cards that are not Werewolves, and every Kindler while the Phoenix is held (CR-15).
6. **Dials.** Pairs of near-identical cards that shift balance without changing a roster's structure let the gym tune
   a deck instead of redesigning it: Moonsage and Hollow Sage (does the fake Sage count as a Werewolf), and the
   proposed Ash Warden and Cinder Hound (which main team a Pyre voter is content with).

## 4. The deal pre-screen

`sim/research/roster-candidates.ts` enumerates every possible centre for a deck (all equally likely) and reports the
exact share of deals in each class. It involves no play and sees only the deal, not the night: movers, copiers,
disguises and bites (other than the proposed Alpha's lone bite) are not modelled.

| Candidate | P | no wolf | one wolf | 2+ wolves | Centaurs outvoted | no info held | Pyre absent | any flag | hands W / C / P |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| LP5 | 5 | 11% | 54% | 36% | 29% | 11% | 11% | 43% | 1.3 / 2.5 / 1.3 |
| GP5 | 5 | 11% | 54% | 36% | 29% | 11% | 11% | 43% | 1.3 / 2.5 / 1.3 |
| MP5 | 5 | 11% | 54% | 36% | 29% | 11% | 11% | 43% | 1.3 / 2.5 / 1.3 |
| HD5 | 5 | 11% | 54% | 36% | 18% | 11% | - | 34% | 1.9 / 3.1 / 0.0 |
| SP5 | 5 | 11% | 54% | 36% | 29% | 2% | 11% | 39% | 1.3 / 2.5 / 1.3 |
| PY6 | 6 | 8% | 50% | 42% | 45% | 8% | 8% | 54% | 2.0 / 2.7 / 1.3 |
| MP6 | 6 | 8% | 50% | 42% | 45% | 8% | 8% | 54% | 2.0 / 2.7 / 1.3 |
| GP6 | 6 | 8% | 50% | 42% | 45% | 8% | 8% | 54% | 2.0 / 2.7 / 1.3 |
| HS6 | 6 | 1% | 21% | 77% | 45% | 8% | 8% | 46% | 2.0 / 2.7 / 1.3 |
| SP6 | 6 | 8% | 50% | 42% | 12% | 1% | 8% | 20% | 1.3 / 3.3 / 1.3 |
| P7 | 7 | 7% | 47% | 47% | 8% | 7% | 1% | 19% | 1.4 / 3.5 / 2.1 |
| CH7 | 7 | 7% | 47% | 47% | 8% | 7% | 1% | 19% | 1.4 / 3.5 / 2.1 |
| EM7 | 7 | 7% | 47% | 47% | 0% | 1% | 7% | 8% | 1.4 / 4.2 / 1.4 |
| KH7 | 7 | 1% | 18% | 82% | 17% | 1% | - | 18% | 2.8 / 4.2 / 0.0 |
| WS7 | 7 | 7% | 47% | 47% | 8% | 1% | 1% | 15% | 1.4 / 3.5 / 2.1 |
| P8 | 8 | 1% | 14% | 85% | 24% | 1% | 1% | 25% | 2.2 / 3.6 / 2.2 |
| EM8 | 8 | 1% | 14% | 85% | 12% | 1% | 6% | 13% | 2.2 / 4.4 / 1.5 |
| CH8 | 8 | 1% | 14% | 85% | 24% | 1% | 1% | 25% | 2.2 / 3.6 / 2.2 |
| HH8 | 8 | 6% | 44% | 51% | 0% | 0% | - | 6% | 2.2 / 5.8 / 0.0 |
| CG8 | 8 | 1% | 14% | 85% | 30% | 0% | 6% | 31% | 2.6 / 3.9 / 1.5 |
| P9 | 9 | 1% | 12% | 87% | 9% | 1% | 1% | 10% | 2.3 / 4.5 / 2.3 |
| GP9 | 9 | 1% | 12% | 87% | 9% | 1% | 1% | 10% | 2.3 / 4.5 / 2.3 |
| TH9 | 9 | 1% | 12% | 87% | 16% | 1% | - | 16% | 3.8 / 5.3 / 0.0 |
| P10 | 10 | 0% | 11% | 89% | 0% | 0% | 0% | 1% | 2.3 / 5.4 / 2.3 |
| GP10 | 10 | 0% | 11% | 89% | 0% | 0% | 0% | 0% | 2.3 / 5.4 / 2.3 |
| CG10 | 10 | 0% | 11% | 89% | 0% | 0% | 0% | 0% | 2.7 / 5.0 / 2.3 |

Columns: **no wolf / one wolf / 2+ wolves** count held cards that count as Werewolves. **Centaurs outvoted** is the
share of deals where Centaur-team hands are no more than Werewolf-team hands, as dealt. **No info held** means no
Centaur-team card with a look at a player or a count is in a hand. **Pyre absent** means no Pyre card is held.
**Any flag** is the share of deals with at least one of: no wolf held, wolf parity (Werewolf-team hands at least half
the table), Centaurs outvoted, or no information card held. The last column is the mean number of hands per team. The
JSON also carries `absentShare` (a deck team with nobody at the table), which the gym uses as a free pre-screen.

What it already says:

- **Pyre Six has the Centaurs outvoted in 45% of deals and Little Pyre in 29%.** The Moonsage and a two-card Pyre
  cost the Centaurs voters before anything is said. Pyre Eight is at 24%.
- **Ember Seven, Ember Eight and Horse Hall are the cleanest** ready candidates (any flag 8%, 13% and 6%): fewer
  non-Centaur cards, so the Centaurs keep a voting margin in almost every deal.
- **Hollow Six trades one flag for another:** the no-wolf deal almost disappears (1%), but two or more Werewolf cards
  are held in 77% of deals.
- **The pre-screen made me drop the Alpha from the 5 to 7 player candidates.** A lone bite at 5 leaves the Centaurs
  outvoted in most deals (79% flagged in the first draft of Steady Pyre), so the Alpha is proposed for 8 or more.
- At 9 and 10 players the deal classes are nearly constant (any flag at most 16%), so draw variance there must come
  from the night (V3) and the vote (V4), not from the centre.

## 5. New characters

**Implemented (9 Dec 2026):** the Apprentice (built as the **Apprentice Sage**), the Bellwether, the Whelp, the
Outrider and the Stray Outrider, in the extended library; their `proposedRoles` status in the JSON is `implemented`.
The others are still proposals. Each entry is a proposal with a prediction; the JSON holds the same text under
`proposedRoles`. Where the build differs from the proposal it says so under **Built**. Two owner rules came with the
build: the Outrider counts the Werewolf TEAM, and with no Werewolf held the Werewolf team stands in for the wolves
(below, after the Stray Outrider). The same batch added a new character, the Turncoat (after the Stray Outrider too). Heuristic numbers refer to docs/research/log.md.

### Tier 1: cheap to build from existing primitives

#### Alpha (`alpha`, Werewolf team)

- **Card:** "Werewolf. Alone, may bite a player." You are a Werewolf and wake with the pack. If no other pack card
  was dealt, you wake again last: look at one other player's card, then decide whether to bite them (the Biter's bite:
  they join the Werewolf team at dawn, are told, and are not a Werewolf). With another pack card dealt you are a plain
  Werewolf. A deck uses Alphas in place of its Werewolves, so that any lone wolf can bite. For 8 or more players: the
  deal pre-screen shows that at 5 to 7 with a Pyre a bite leaves the Centaurs outvoted.
- **Targets:** V1 wolves held varies 0/1/2; V4 voter arithmetic.
- **Prediction:** In lone-wolf draws the Werewolf team's win share rises from about 15% to 30-40%; pair draws are
  unchanged, so the gap between the two classes narrows.
- **Engine needs:** a night action made of the Biter's two steps with onlyIfAlone: "pack" (no new effect); decide
  whether the lone Alpha also keeps the scent (proposed: no).
- **Tell analysis:** The table knows a lone Alpha bites, so in every draw with a wolf it can assume two Werewolf-team
  voters; that removes a guess, it does not hand anyone a computable safe option (heuristic 8). The bitten player keeps
  true night results and knows a wolf, so a bitten Sage is strong (the calibration's worry about the Biter at small
  tables). The bitten seat is not a Werewolf, so it is a free decoy for the wolves (heuristic 16): pair with a rule or
  card that makes its elimination cost something, or accept it as the lone wolf's compensation.

#### Whelp (`whelp`, Werewolf team)

- **Card:** "Becomes a Werewolf if nobody holds one". You are not a Werewolf, but you side with them and know nothing
  at night. If at dawn no player holds a Werewolf card, your card becomes a Werewolf for the rest of the game and
  whoever holds it is told (and is told the centre census). Otherwise you win when the Werewolf team wins.
- **Targets:** V1 no-wolf draws.
- **Prediction:** Removes the no-wolf draw class (10% of deals at 5 players with two wolf cards) without adding a
  third pack voter in ordinary draws.
- **Engine needs:** generalise the `heir` flag to name what it inherits (a tag), read at dawn after the moves.
- **Tell analysis:** It holds no information, so there is nothing to run backwards (heuristic 8). In ordinary draws it
  is one more Werewolf-team seat whose elimination is a non-event, a free decoy (heuristic 16), like the Spooker or
  Moonsage; count it in the voter arithmetic. When it turns it is a wolf with no cover story except the census it is
  handed at dawn.
- **Built:** as proposed. `heir` now names what the card becomes (`"phoenix"` for the Heir, `"werewolf"` for the
  Whelp); a turned card is recorded in `GameState.turned` (by card instance), so it stays a Werewolf wherever it moves.
  It turns only if no player HOLDS a Werewolf card at dawn, whatever the deck holds. The census it is told follows the
  table's Den Census rule (none when that is off). Several held Whelps all turn.

#### Apprentice Sage (`apprentice`, Centaur team)

- **Card:** "Reads a card if the Sage is away". In the Sage's turn: if no player was dealt the Sage, you read one
  other player's card exactly as the Sage would. If a Sage was dealt, you learn only that (not where). A shadow twin of
  the Sage passes for the Sage here too: you act only when the true Sage lies in the centre.
- **Targets:** V2 lumpy information: the Sage stranded in the centre.
- **Prediction:** The class 'no read at the table' falls from 3 in 8 deals to about 1 in 9 at 5 players, and the class
  'two reads' does not grow. The Sage twin can claim Apprentice with a true night, so the claim is contestable.
- **Engine needs:** a step condition `ifNotDealt: <role>` beside `onlyIfAlone`; a `learnDealt` effect (yes/no).
- **Tell analysis:** A claimed Apprentice read asserts that the Sage is in the centre, which the pack's census can
  check and the table cannot; a wolf that contradicts it reveals its census (heuristic 8 working against the wolves).
  The Sage twin has a true Sage night and can claim Apprentice, so the read stays contestable, and at most one true read
  exists per draw, which keeps heuristic 3 (two honest looks end the game) from firing more often.
- **Built:** named Apprentice Sage. Its own entry right after the Sage's (`apprentice`, declared to follow `read`), so
  it wakes in the Sage's turn in the default order. Step 1 (automatic) tells it whether ANOTHER player was dealt a card
  that passes for a Sage (the Sage, a Moonsage or a Hollow Sage: `learnDealt`); step 2, the read, happens only if none
  was (`ifNotDealt: "sage"`). So it acts exactly when no Sage-looking card was dealt to a player; a twin dealt with the
  Sage in the centre also blocks it (the twin "passes for the Sage here too").

#### Bellwether (`bellwether`, Centaur team)

- **Card:** "Breaks a tie with their vote". You have no night action. If the vote ends in a tie for the most votes and
  whoever holds this card voted for one of the tied seats, only that seat is eliminated. The power is the card's: if it
  is moved, its new holder has it, untold.
- **Targets:** V4 parity bloc and split votes.
- **Prediction:** A wolf bloc can no longer win a parity draw by arithmetic unless it holds or neutralises the
  Bellwether; the Centaurs' free hedge stays dead (a tie still takes exactly one seat). Centaur win share in draws where
  wolf-team hands >= Centaur hands rises from under 10% to 25-40%.
- **Engine needs:** a vote modifier `breaksTie` in resolveVote, applied before Blood Price.
- **Tell analysis:** It gives nobody information. The tell runs through the vote: a holder who announces itself tells
  the pack whom to steal from or whose target to avoid tying with, and a wolf can claim it without cost because the
  claim is uncheckable until a tie happens. It is not after-talk power in the sense of heuristic 2: it is committed with
  the ballot, and its holder can be targeted (heuristic 10).
- **Built:** `vote.breaksTie`, applied to the tally's tie before protections, immunity and the Blood Price. Edge cases
  decided: the tie must be for the most votes and reach the "Votes to eliminate" threshold; if the seat it picks is
  protected or immune, nobody falls (the card says "only that seat"); with several Bellwethers it applies only when all
  holders who voted into the tie picked the same seat.

#### Outrider (`outrider`, Centaur team)

- **Card:** "Counts the Werewolves beside them". After the cards have moved, you learn how many of your two neighbours
  hold a Werewolf card: 0, 1 or 2, never which. Like the Herder's count it sees through disguises.
- **Targets:** V2 lumpy information.
- **Prediction:** A small fact in every draw instead of a hit-or-miss read: with an Outrider in place of the Sage, the
  spread of Centaur win share across draws narrows. Never convicts alone (1 of 2 is a coin), so it feeds talk.
- **Engine needs:** `count` with zone "neighbours" (the effect exists for the centre).
- **Twin:** `strayoutrider`.
- **Tell analysis:** A single true number is what heuristic 6 warns about, but this one is local (two seats), not
  global, and its twin can state a different count with equal standing. A count of 1 never convicts alone. The risk is
  seat geometry: an Outrider between two claimed Centaurs who reports 0 clears both at once, so it must not sit in a
  deck without the Stray Outrider.
- **Built, with the owner's change (9 Dec):** it counts neighbours who are actually on the Werewolf TEAM when it wakes,
  not Werewolf cards: a Werewolf, a wolf ally, a copy of either, or a bitten player. So it wakes last (phase "last",
  after the bite; a new order rule keeps it after every move), and an Eavesdropper's overhear now follows it. Effect
  `countNeighbours`. The deck rule "an Outrider needs a Stray Outrider" is advice here, not enforced by the lobby.

#### Stray Outrider (`strayoutrider`, Werewolf team)

- **Card:** "Counts like an Outrider, passes as one". A wolf ally, not a Werewolf. You act in the Outrider's turn and
  learn the same true count; every look at your card shows an Outrider.
- **Targets:** keeps the Outrider's count contestable (heuristic 6).
- **Engine needs:** twinOf outrider, looksAs outrider.
- **Tell analysis:** It knows the true count and may lie about it, exactly as the Stray Herder does for the Herder; it
  does not know the pack, so its lie can collide with a wolf's story (heuristic 5). It is not a Werewolf: a free decoy
  (heuristic 16).
- **Built:** as proposed (a shadow twin: same action, passes as an Outrider).

#### Rule: with no Werewolf held, the Werewolf team stands in (owner rule, 9 Dec, built)

If no player holds a Werewolf card at the count (after any Whelp has turned at dawn) but someone is on the Werewolf
team, every Werewolf-team player (a wolf ally's holder, or a bitten player) counts as a Werewolf for the result. How it
fits the existing order of resolution (shared/engine.ts `resolveVote`):

- The decoy (Stalking Horse) still comes first and still wins for the Werewolf team.
- With stand-ins the ordinary rule applies, with W counting them: Blood Price W > C, or W >= 1 without it. So a
  Centaur eliminated, or nobody eliminated, is a Werewolf-team win (before, nobody eliminated was a Centaur win and a
  death handed the win to the Werewolf team's survivors only).
- If nobody at all is on the Werewolf team, nothing changed: nobody eliminated is a Centaur win, a death is no main
  team's win. The "surviving members" result is gone.
- The Pyre is a separate team: a Kindler never stands in. The burning, "A burning denies the wolves" and the Kindler
  rules read W as before (with stand-ins counted), so a burning still denies a Werewolf-team win and the Centaurs keep
  a win that came from W.
- "Condemned Blood Price" still discounts a Centaur only Werewolf-team players voted for.

Prediction: draws with a wolf team but no Werewolf held stop being a near-free Centaur win (nobody eliminated) and
become a hunt for the allies; with the Whelp in the deck they mostly vanish anyway.

#### Turncoat (`turncoat`, Centaur team; owner request, 9 Dec, built)

- **Card:** "Joins the first foe it looks at". Look at another player's card; if it shows a character not on the
  Centaur team, become a PASSIVE copy of it and stop; otherwise you may look at a second player's card, with the same
  rule. A passive copy has the copy's team, whether it is a Werewolf, its win rule and its card's vote powers; it wakes
  with that role's GROUP actions still to come tonight (the pack, the brood) but performs none of its own actions and
  gets no chat or day power. It copies what it is SHOWN (a disguise or night noise fools it). Seeing nothing hostile,
  it stays on the Centaur team.
- **Decided edge cases:** a loner counts as "not on the Centaur team" (it then holds a Cuckoo or Oxpecker with no mark,
  and loses); copying the Phoenix makes its holder a Phoenix (the Pyre burns it); the second look may repeat the first
  seat (it learns nothing new). Its turn sits in the look phase, after the Apprentice Sage's, so by default the groups
  have already woken and it joins none; a host order that moves the pack later lets it wake with the pack.
- **Engine:** effect `convert`, step flag `unlessCopied`, `GameState.passive`.
- **Tell analysis:** it can claim two true looks, and a Turncoat that saw a foe is now on that side with a true read of
  one enemy seat, which makes its claims the most dangerous on the table for the Centaurs. A Turncoat who stays
  Centaur knows two seats showed Centaur-team cards.

### Tier 2: needs a new effect

#### Augur (`augur`, Centaur team)

- **Card:** "Learns if two players are on one team". Pick two other players. You learn whether their cards, as dealt,
  are on the same team or on different teams (a disguise shows its own team). You learn no role and no team.
- **Targets:** V2 lumpy information.
- **Prediction:** Relational facts cannot convict without an anchor, so no single Augur result decides a draw; chains
  of two honest facts do. Expect fewer Centaur sweeps than with a Sage and more judged theory of mind.
- **Engine needs:** a `compare` effect.
- **Tell analysis:** A same-or-different fact needs a second fact to anchor it, so no defector choice becomes
  computably safe (heuristic 8) and no world space collapses on one number (heuristic 6). A wolf can fake the claim
  cheaply and uncheckably, which is the credible-but-uncheckable kind of claim that lesson 1 says makes talk decide.
  With three teams a 'different' result does not say which two.

#### Hackles (`hackles`, Werewolf team)

- **Card:** "Werewolf who feels every look". You are a Werewolf and wake with the pack. At the end of the night you
  learn which seats looked at your card tonight (not what they are).
- **Targets:** V3 the true read of the only Werewolf.
- **Prediction:** The sweep class 'Sage reads the only wolf' (20 of 20 Centaur wins in hub S3) becomes a duel: the
  wolf knows who read it and can accuse first with a mirrored read. Centaur share in that class falls to 60-75%. Risk
  (heuristic 8): the table knows the card exists, so a pre-emptive counter-read is itself evidence; pair with a Hollow
  Sage so the mirror is believable.
- **Engine needs:** a `learnLookers` effect in the last phase.
- **Tell analysis:** This is information handed to a liar, the case heuristic 8 is about: the table knows the card
  exists, so a pre-emptive 'I read X as a Werewolf' aimed at the real reader is itself evidence. It only works where the
  mirrored claim is believable on other grounds: a Hollow Sage in the deck, so that two Sage claimants are normal and
  voting either can win (heuristic 15).

#### Changeling (`changeling`, Werewolf team)

- **Card:** "Werewolf who takes a player's shape". You are a Werewolf outside the pack. You wake with the copiers and
  look at one other player's card: for the rest of the night you perform that role's night action in its turn, and every
  look at your card shows that role. You stay a Werewolf. If the card you saw wakes with the pack, you learn only that
  seat and do nothing more.
- **Targets:** V2/V3 the wolf twin stranded without its original; claim counting at 8+ seats.
- **Prediction:** A twin of whatever was dealt: its claim always duplicates a HELD role, so a duel exists in every
  draw and eliminating either duellist can win. At 8 players the claim-count win path falls from near-certain to
  contested.
- **Engine needs:** `adopt` with a kept team and wolf tag (a copier that does not change sides); looksAs set at night.
- **Tell analysis:** Its claim is always of a role someone else holds, so claim counting sees one over-claim in every
  draw and cannot say which claimant is the wolf; because it counts as a Werewolf, voting either duellist can win
  (heuristic 15). It does not know the pack, so its story can collide with a pack member's (heuristic 5). It makes the
  Echo's honest duplicate claims suspect too, which is wanted.

#### Ash Warden (`ashwarden`, Pyre)

- **Card:** "Kindler who also wins with the Centaurs". You are a Kindler: you learn the Phoenix's seat and the brood.
  You win when the Phoenix burns, and also whenever the Centaur team wins the main result.
- **Targets:** V4 Pyre votes never land on wolves.
- **Prediction:** Swapping one Kindler-kind for an Ash Warden moves about 8-12 points of win share from the Werewolf
  team to the Centaurs in Pyre rosters at 7+ seats (the Pyre's votes stop being dead votes).
- **Engine needs:** a second win condition on a card (`alsoWinsWith: "centaur"`).
- **Dial pair:** `cinderhound`.
- **Tell analysis:** It has every Kindler's knowledge and two ways to win, so its pushes are harder to read: steering
  votes onto a wolf is consistent with a Centaur and with an Ash Warden. While a Phoenix is held its own elimination is
  still a non-event that the wolves win (heuristic 16, CR-15), unless it is used together with the Tinder or
  `kindlerDeathVoids`.

#### Tinder (`tinder`, Pyre)

- **Card:** "Kindler whose fall is a burning too". You are a Kindler: you learn the Phoenix's seat and the brood. If
  whoever holds this card is eliminated, that is a burning, exactly as if a Phoenix fell.
- **Targets:** V1 the Pyre's goal changes with the deal; the Kindler as a free wolf decoy (CR-15).
- **Prediction:** The wolves stop pushing the Kindler (its fall now denies them), so the F6 class stops being
  wolf-heavy; the Pyre's share rises by up to 10 points, so use it in place of the Lure, not beside it.
- **Engine needs:** probably none: a card with both the kindler and the phoenix tag; check `learnSeats` and the Heir.
- **Tell analysis:** It removes the free decoy heuristic 16 describes (a Kindler's fall while the Phoenix is held):
  the wolves now lose by it. The table can run the Pyre's choice backwards only as far as 'some Pyre card wants to
  fall', the same uncertainty the Phoenix already creates. It gives the Pyre two targets, so it must replace a Kindler
  kind, not be added.

### Tier 3: dials and day powers

#### Cinder Hound (`cinderhound`, Pyre)

- **Card:** "Kindler who also wins with the Werewolves". You are a Kindler. You win when the Phoenix burns, and also
  whenever the Werewolf team wins the main result.
- **Targets:** a balance dial, the Ash Warden's opposite.
- **Prediction:** Moves win share toward the Werewolf team by a similar amount; for Centaur-heavy rosters (two-team
  style tables at 8+).
- **Engine needs:** `alsoWinsWith: "werewolf"`.
- **Dial pair:** `ashwarden`.
- **Tell analysis:** The mirror case: a Kindler that is content with a wolf win has no reason to expose the pack, and
  the pack does not know it. It adds a Werewolf-aligned voter the pre-screen does not count; use it only where the
  Centaurs are ahead on voters.

#### Crier (`crier`, Centaur team)

- **Card:** "May call one show of hands". You do nothing at night. Once during the day you may call a show of hands:
  every player names a seat in secret, and all the names are shown together. It binds nobody.
- **Targets:** V4 Centaur votes split under a closed vote.
- **Prediction:** Vote concentration rises (median c +0.1) and split-vote Centaur losses fall by a third at 7+ seats;
  the pack reads the same poll, so wolf ties get easier at parity. Also worth testing as a table rule (`strawPoll`).
- **Engine needs:** a day power and a short table-wide prompt (the opening-statements machinery).
- **Tell analysis:** The poll is public and anyone may lie in it, so it hands no private information to liars
  (heuristic 8); what it reveals is where honest votes are split, and the pack reads that too, which helps a tie at
  parity (heuristic 13). It acts before the vote and can be answered by talk, so it is not after-talk power (heuristic
  2).

### Proposed rules

Also not implemented, and not in `shared/settings.ts`:

- **`dealFloor`:** Redeal until every team in the deck has a card in a hand (at least one Werewolf held; with a Pyre,
  at least one Pyre card held). Why: Removes the absent-team draws (absentShare in dealClasses) at no cost in play; the
  research sessions already redealt until a wolf was held. Common knowledge that a wolf is held makes 'eliminate nobody'
  unplayable, which tables already treat as a tell. Prediction: absentShare to 0; liveShare rises by roughly the old
  absentShare times the roster's liveShare.
- **`strawPoll`:** One table-wide show of hands at a fixed point of the day (the Crier's power as a rule). Why: Split
  votes are the Centaurs' main way to lose at 7+ seats. Prediction: As for the Crier, in every draw rather than only
  when it is dealt.

## 6. Candidate rosters

Every deck has 3 centre cards unless the table says otherwise. "ready" candidates can be played today; "needs-roles" candidates name the proposed
roles they wait for. Ranges are for the roster's value over natural draws on one harness and one model; each range is
a registered prediction that the true value lies inside it with the stated confidence, and the gym scores them with a
Brier score. Comparisons predict the direction of a difference against the control.

### 5 players

| Id | Name | Deck (centre 3) | Rules | Status | Priority |
| --- | --- | --- | --- | --- | --- |
| LP5 | Little Pyre (control) | werewolf x2, phoenix, lure, sage, rustler, sentry, centaur | defaults | ready | 1 |
| GP5 | Gleaned Pyre | werewolf x2, phoenix, lure, sage, rustler, sentry, gleaner | defaults | ready | 1 |
| MP5 | Mirage Pyre | werewolf, mirage, phoenix, lure, sage, rustler, sentry, centaur | defaults | ready | 2 |
| HD5 | Hollow Drover (two teams) | werewolf, hollowsage, spooker, sage, drover, sentry, centaur, rustler | defaults | ready | 3 |
| SP5 | Steady Pyre | werewolf x2, phoenix, lure, sage, apprentice, rustler, sentry | defaults | ready | 2 |

**LP5, Little Pyre (control).** The built-in 5-player deck. Known weak classes: both wolves held with Sage and Rustler
in the centre (wolves 10 of 15), and opening statements tip the burn class to the Centaurs.
Registered (natural draws, confidence 0.65 each): liveShare 0.35-0.6; lopsidedShare 0.15-0.35; centaur 0.35-0.5;
werewolf 0.3-0.45; pyre 0.15-0.3.

**GP5, Gleaned Pyre.** Based on LP5. Centaur -> Gleaner. The Gleaner brings one centre card back into play, so the
centre lottery matters less: a stranded Sage, Rustler, Phoenix or second wolf returns in a third of nights each.
Registered (natural draws, confidence 0.5 each): liveShare 0.45-0.7; lopsidedShare 0.1-0.3; centaur 0.33-0.48;
werewolf 0.3-0.45; pyre 0.18-0.33.
Comparison `GP5>LP5.live`: liveShare(GP5) > liveShare(LP5), confidence 0.6 (centre lottery equalised).

**MP5, Mirage Pyre.** Based on LP5. One Werewolf -> Mirage. 54% of deals hold exactly one wolf; a lone Mirage can
frame a Centaur for the Sage, which gives the lone wolf a credible story.
Registered (natural draws, confidence 0.5 each): liveShare 0.4-0.65; lopsidedShare 0.12-0.32; centaur 0.3-0.45;
werewolf 0.33-0.5; pyre 0.15-0.3.
Comparison `MP5>LP5.wolf1`: winShare.werewolf in wolves1 draws(MP5) > winShare.werewolf in wolves1 draws(LP5),
confidence 0.6 (lone-wolf credibility).

**HD5, Hollow Drover (two teams).** Based on Q1D Moon and Drover. The two-team probe at 5: Q1D with a Hollow Sage, so
voting the fake Sage can win. Three wolf-team cards: all three held in 18% of deals is a wolf majority.
Registered (natural draws, confidence 0.5 each): liveShare 0.3-0.55; lopsidedShare 0.3-0.55; centaur 0.5-0.7; werewolf
0.3-0.5.

**SP5, Steady Pyre.** Based on LP5. Centaur -> Apprentice: a stranded Sage's read is taken by the Apprentice, so the
no-read class shrinks from 3 deals in 8 to 1 in 9. (An Alpha was dropped here: the pre-screen shows a lone bite at 5
leaves the Centaurs outvoted in most deals.)
Registered (natural draws, confidence 0.45 each): liveShare 0.55-0.75; lopsidedShare 0.05-0.2; centaur 0.33-0.47;
werewolf 0.33-0.47; pyre 0.15-0.28.
Comparison `SP5>LP5.live`: liveShare(SP5) > liveShare(LP5), confidence 0.6 (information lottery damped).

### 6 players

| Id | Name | Deck (centre 3) | Rules | Status | Priority |
| --- | --- | --- | --- | --- | --- |
| PY6 | Pyre Six (control) | werewolf x2, phoenix, lure, sage, moonsage, rustler, centaur, pickpocket | `bloodPriceCondemned: true` | ready | 1 |
| MP6 | Veiled Six | werewolf, mirage, phoenix, lure, sage, moonsage, rustler, centaur, pickpocket | `bloodPriceCondemned: true` | ready | 1 |
| GP6 | Gleaned Six | werewolf x2, phoenix, lure, sage, moonsage, rustler, gleaner, pickpocket | `bloodPriceCondemned: true` | ready | 2 |
| HS6 | Hollow Six | werewolf x2, phoenix, lure, sage, hollowsage, rustler, centaur, pickpocket | `bloodPriceCondemned: true` | ready | 2 |
| SP6 | Steady Six | werewolf x2, phoenix, lure, sage, apprentice, rustler, pickpocket, bellwether | defaults | ready | 2 |

**PY6, Pyre Six (control).** The built-in 6-player deck. Known weak classes: wolves near-spectators when one wolf is
held; Pyre-heavy when both Sages are in the centre.
Registered (natural draws, confidence 0.65 each): liveShare 0.3-0.55; lopsidedShare 0.2-0.4; centaur 0.35-0.5;
werewolf 0.15-0.3; pyre 0.25-0.45.

**MP6, Veiled Six.** Based on PY6. One Werewolf -> Mirage: the lone wolf gets credibility power, the fix the 6-player
session never tried for its starved wolves.
Registered (natural draws, confidence 0.5 each): liveShare 0.4-0.62; lopsidedShare 0.15-0.35; centaur 0.3-0.45;
werewolf 0.25-0.4; pyre 0.22-0.4.
Comparison `MP6>PY6.wolf`: winShare.werewolf(MP6) > winShare.werewolf(PY6), confidence 0.65 (lone-wolf credibility).

**GP6, Gleaned Six.** Based on PY6. Centaur -> Gleaner: the same centre-lottery equaliser as GP5, at 6.
Registered (natural draws, confidence 0.5 each): liveShare 0.4-0.62; lopsidedShare 0.15-0.35; centaur 0.33-0.48;
werewolf 0.18-0.33; pyre 0.25-0.42.
Comparison `GP6>PY6.live`: liveShare(GP6) > liveShare(PY6), confidence 0.55 (centre lottery equalised).

**HS6, Hollow Six.** Based on PY6. Moonsage -> Hollow Sage: voting the fake Sage can now win, and the no-wolf deal
almost disappears. Cost: three Werewolf cards, all held in 24% of deals.
Registered (natural draws, confidence 0.5 each): liveShare 0.35-0.6; lopsidedShare 0.2-0.4; centaur 0.35-0.5; werewolf
0.25-0.42; pyre 0.2-0.36.

**SP6, Steady Six.** Based on PY6. Pyre Six without its Moonsage and Centaur: an Apprentice for the stranded Sage and
a Bellwether against forced ties (so the default Blood Price can stay).
Registered (natural draws, confidence 0.45 each): liveShare 0.5-0.72; lopsidedShare 0.08-0.22; centaur 0.33-0.47;
werewolf 0.28-0.42; pyre 0.2-0.35.

### 7 players

| Id | Name | Deck (centre 3) | Rules | Status | Priority |
| --- | --- | --- | --- | --- | --- |
| P7 | Pyre Seven (control) | werewolf x2, phoenix, lure, embercarrier, sage, rustler, sentry, centaur, pickpocket | defaults | ready | 1 |
| CH7 | Pyre Seven with Chiron | werewolf x2, phoenix, lure, embercarrier, sage, rustler, sentry, chiron, pickpocket | defaults | ready | 1 |
| EM7 | Ember Seven | werewolf x2, phoenix, embercarrier, sage, rustler, sentry, centaur, pickpocket, echo | defaults | ready | 2 |
| KH7 | Hollow Court (two teams) | werewolf x2, hollowsage, strayherder, sage, herder, rustler, sentry, centaur x2 | defaults | ready | 3 |
| WS7 | Warden Seven | werewolf x2, phoenix, lure, ashwarden, sage, apprentice, rustler, pickpocket, bellwether | defaults | needs-roles (ashwarden) | 2 |

**P7, Pyre Seven (control).** The built-in 7-player deck; its ember scenario was W 6, Pyre 3, C 2 of 10. Centaurs
average 3.5 hands of 7 and lose to split votes.
Registered (natural draws, confidence 0.6 each): liveShare 0.35-0.6; lopsidedShare 0.15-0.35; centaur 0.2-0.35;
werewolf 0.4-0.55; pyre 0.2-0.35.

**CH7, Pyre Seven with Chiron.** Based on P7. Centaur -> Chiron: a double vote in (usually) Centaur hands lets three
Centaurs outvote two wolves and a stray Pyre vote. Held, not dealt, so a moved Chiron cuts both ways.
Registered (natural draws, confidence 0.5 each): liveShare 0.4-0.65; lopsidedShare 0.12-0.3; centaur 0.28-0.42;
werewolf 0.33-0.48; pyre 0.2-0.35.
Comparison `CH7>P7.centaur`: winShare.centaur(CH7) > winShare.centaur(P7), confidence 0.65 (vote weight against split
votes).

**EM7, Ember Seven.** Based on P7. Lure -> Echo: a two-card Pyre (4.2 Centaur hands of 7 instead of 3.5) and no
dressed-Phoenix class. The risk is a Pyre that rarely wins.
Registered (natural draws, confidence 0.5 each): liveShare 0.3-0.55; lopsidedShare 0.15-0.35; centaur 0.35-0.5;
werewolf 0.35-0.5; pyre 0.1-0.22.
Comparison `EM7>P7.centaur`: winShare.centaur(EM7) > winShare.centaur(P7), confidence 0.7 (more Centaur voters).

**KH7, Hollow Court (two teams).** Based on K7 Shadow Court. Shadow Court with the fix its own write-up proposed and
never ran: Moonsage -> Hollow Sage. K7 itself went 19-0 to the Centaurs on its duel night.
Registered (natural draws, confidence 0.5 each): liveShare 0.25-0.5; lopsidedShare 0.35-0.6; centaur 0.6-0.8; werewolf
0.2-0.4.

**WS7, Warden Seven.** Based on P7. Pyre Seven with the Ember-Carrier's seat given to an Ash Warden (a Pyre vote that
can land on a wolf) with an Apprentice and a Bellwether.
Registered (natural draws, confidence 0.4 each): liveShare 0.5-0.72; lopsidedShare 0.08-0.22; centaur 0.32-0.45;
werewolf 0.3-0.43; pyre 0.2-0.33.

### 8 players

| Id | Name | Deck (centre 3) | Rules | Status | Priority |
| --- | --- | --- | --- | --- | --- |
| P8 | Pyre Eight (control) | werewolf x2, phoenix, lure, embercarrier, sage, hollowsage, echo, sentry, centaur, rustler | `bloodPriceCondemned: true` | ready | 1 |
| EM8 | Ember Eight | werewolf x2, phoenix, embercarrier, sage, hollowsage, echo, sentry, centaur, rustler, pickpocket | `bloodPriceCondemned: true` | ready | 1 |
| CH8 | Pyre Eight with Chiron | werewolf x2, phoenix, lure, embercarrier, sage, hollowsage, echo, sentry, chiron, rustler | `bloodPriceCondemned: true` | ready | 2 |
| HH8 | Horse Hall (two teams) | werewolf, mirage, stalkinghorse, sage x2, rustler, sentry, centaur x2, pickpocket, echo | defaults | ready | 2 |
| CG8 | Shifting Eight | alpha x2, changeling, phoenix, lure, sage, apprentice, outrider, rustler, pickpocket, bellwether | defaults | needs-roles (alpha, changeling) | 3 |

**P8, Pyre Eight (control).** The built-in 8-player deck: C 4, W 6, nobody 4 in 14 natural games. Three Werewolf cards
and three Pyre cards leave 3.6 Centaur hands of 8.
Registered (natural draws, confidence 0.6 each): liveShare 0.3-0.5; lopsidedShare 0.2-0.4; centaur 0.2-0.35; werewolf
0.35-0.5; pyre 0.2-0.35.

**EM8, Ember Eight.** Based on P8. Lure -> Pickpocket: a fourth Centaur voter on average, and the ember gets the
innocent mover it needs to stay hidden (heuristic 18).
Registered (natural draws, confidence 0.5 each): liveShare 0.38-0.6; lopsidedShare 0.15-0.35; centaur 0.33-0.48;
werewolf 0.33-0.47; pyre 0.12-0.25.
Comparison `EM8>P8.centaur`: winShare.centaur(EM8) > winShare.centaur(P8), confidence 0.7 (more Centaur voters).

**CH8, Pyre Eight with Chiron.** Based on P8. Centaur -> Chiron, the same lever as CH7.
Registered (natural draws, confidence 0.5 each): liveShare 0.35-0.55; lopsidedShare 0.18-0.36; centaur 0.27-0.4;
werewolf 0.32-0.46; pyre 0.2-0.35.
Comparison `CH8>P8.centaur`: winShare.centaur(CH8) > winShare.centaur(P8), confidence 0.6 (vote weight).

**HH8, Horse Hall (two teams).** Two teams with the never-tested Stalking Horse: a pack member whose elimination wins
for the wolves, so a caught pack card is a dilemma, and a Mirage that can dress the Werewolf as the Horse.
Registered (natural draws, confidence 0.45 each): liveShare 0.35-0.6; lopsidedShare 0.25-0.5; centaur 0.5-0.7;
werewolf 0.3-0.5.

**CG8, Shifting Eight.** Based on P8. Pyre Eight with a Changeling instead of the Hollow Sage (a twin of whatever was
dealt) and the dampers.
Registered (natural draws, confidence 0.4 each): liveShare 0.45-0.7; lopsidedShare 0.1-0.25; centaur 0.3-0.45;
werewolf 0.3-0.45; pyre 0.18-0.32.

### 9 players

| Id | Name | Deck (centre 3) | Rules | Status | Priority |
| --- | --- | --- | --- | --- | --- |
| P9 | Pyre Eight topped up (control) | werewolf x2, phoenix, lure, embercarrier, sage, hollowsage, echo, sentry, centaur, rustler, pickpocket | `bloodPriceCondemned: true` | ready | 2 |
| GP9 | Grand Pyre | werewolf x2, hollowsage, phoenix, lure, heir, sage, rustler, sentry, pickpocket, echo, chiron | `bloodPriceCondemned: true` | ready | 2 |
| TH9 | Twin Hall (two teams) | werewolf x2, hollowsage, strayherder, spooker, sage, herder, drover, rustler, sentry, centaur, pickpocket | defaults | ready | 3 |

**P9, Pyre Eight topped up (control).** What the app recommends at 9 today (Pyre Eight plus a Pickpocket). Never
tested.
Registered (natural draws, confidence 0.5 each): liveShare 0.3-0.5; lopsidedShare 0.2-0.4; centaur 0.25-0.4; werewolf
0.35-0.5; pyre 0.15-0.3.

**GP9, Grand Pyre.** An Heir instead of the Ember-Carrier (the Pyre always has a Phoenix, fewer hidden swaps to
rebuild) and a Chiron instead of the plain Centaur.
Registered (natural draws, confidence 0.45 each): liveShare 0.38-0.6; lopsidedShare 0.15-0.35; centaur 0.3-0.45;
werewolf 0.3-0.45; pyre 0.2-0.35.
Comparison `GP9>P9.live`: liveShare(GP9) > liveShare(P9), confidence 0.55 (Pyre always present, Centaur vote weight).

**TH9, Twin Hall (two teams).** Every information claim has a wolf-side twin (Sage, Herder, the rotation). Five
wolf-team cards: all five held in 16% of deals is a wolf majority.
Registered (natural draws, confidence 0.45 each): liveShare 0.3-0.5; lopsidedShare 0.35-0.55; centaur 0.55-0.75;
werewolf 0.25-0.45.

### 10 players

| Id | Name | Deck (centre 3) | Rules | Status | Priority |
| --- | --- | --- | --- | --- | --- |
| P10 | Pyre Eight topped up (control) | werewolf x2, phoenix, lure, embercarrier, sage, hollowsage, echo, sentry, centaur x2, rustler, pickpocket | `bloodPriceCondemned: true` | ready | 3 |
| GP10 | Grand Pyre Ten | werewolf x2, hollowsage, phoenix, lure, heir, sage x2, rustler, sentry, pickpocket, echo, chiron | `bloodPriceCondemned: true` | ready | 3 |
| CG10 | Shifting Ten | alpha x2, changeling, phoenix, lure, ashwarden, sage, apprentice, outrider, augur, rustler, pickpocket, bellwether | defaults | needs-roles (alpha, changeling, ashwarden, augur) | 3 |

**P10, Pyre Eight topped up (control).** What the app recommends at 10 today. Never tested.
Registered (natural draws, confidence 0.45 each): liveShare 0.3-0.5; lopsidedShare 0.2-0.4; centaur 0.3-0.45; werewolf
0.3-0.45; pyre 0.15-0.3.

**GP10, Grand Pyre Ten.** Grand Pyre with a second Sage: at 10 seats two reads are needed to keep the Centaurs'
information per voter level.
Registered (natural draws, confidence 0.4 each): liveShare 0.38-0.6; lopsidedShare 0.15-0.35; centaur 0.33-0.48;
werewolf 0.28-0.42; pyre 0.18-0.32.

**CG10, Shifting Ten.** The full proposed kit at 10: many small information sources instead of one big one, a
universal twin, and a Pyre vote that can land on a wolf.
Registered (natural draws, confidence 0.35 each): liveShare 0.45-0.7; lopsidedShare 0.1-0.25; centaur 0.3-0.45;
werewolf 0.3-0.45; pyre 0.18-0.32.

### From the 22 Nov research sessions (CR-24, added 10 Dec 2026)

The 22 Nov roster sessions left decks and card ideas that were registered or requested but never played
(`docs/research/change-requests.md` CR-24). They are entered here so the gym's funnel treats them like every other
candidate. Predictions below were registered on 10 Dec, before any gym game on these decks; the 22 Nov fixed-scenario
results they cite are on another harness and are not pooled. The seven ready decks are in `gym/rosters/` and on
campaign c3's `later` list. MH8, MC8 and NP8 deal 4 centre cards (12 cards for 8 seats), as players-8 designed them.

| Id | Name | Deck | Rules | Status | Priority | Source |
| --- | --- | --- | --- | --- | --- | --- |
| P7A | Pyre Seven, partial census | as P7 | `census: "allButOne"` | ready | 2 | players-7 A3 |
| PYS6 | Pyre Six with the Stalking Horse | PY6 with stalkinghorse for moonsage | `bloodPriceCondemned: true` | ready | 2 | players-6b PYS6 |
| HC6 | Hollow Court Six (two teams) | werewolf, hollowsage, duncentaur, sage x2, centaur x2, rustler, pickpocket | `bloodPriceCondemned: true` | ready | 3 | players-6b HC6 |
| HU6 | Interrupt and stealers (two teams) | werewolf x2, hush, sage, echo, cutpurse, pickpocket, centaur, sentry | `bloodPriceCondemned: true` | ready | 3 | players-6 HU6 |
| G7 | Glamour and Hush Seven (two teams) | werewolf, glamour, hush, sage, echo, rustler, sentry, centaur x2, cutpurse | defaults | ready | 3 | players-7 G7 |
| MH8 | Mirror Hall with the Hollow Sage (two teams, control) | werewolf x2, hollowsage, duncentaur, sage x2, centaur x2, rustler, sentry, pickpocket, drifter (centre 4) | defaults | ready | 3 | players-8 M1H |
| MC8 | Mirage Court (two teams) | MH8 with mirage for one werewolf (centre 4) | defaults | ready | 3 | players-8 round 2 "M1" |
| PW6 | Prowler Six | werewolf x2, phoenix, lure, sage, prowler, rustler, latecomer, sentry | `bloodPriceCondemned: true` | needs-roles (prowler) | 3 | R6-7 |
| TL8 | Pyre Eight with the Tattered Lure | P8 with tatteredlure for lure | `bloodPriceCondemned: true` | needs-roles (tatteredlure) | 2 | R8-4 |
| NP8 | Mirror Hall with the Night Pickpocket (two teams) | MH8 with nightpickpocket for drifter (centre 4) | `bloodPriceCondemned: true` | needs-roles (nightpickpocket) | 3 | R8-6 |

**P7A.** On 22 Nov the full census let a wolf the ember had moved prove it to himself and confess (5-0); with
`allButOne` the same night went Centaurs 4, Pyre 1 and players-7 recommended it for P7. Never tried on natural deals.
Registered (confidence 0.5): liveShare 0.4-0.65; lopsidedShare 0.12-0.3; centaur 0.22-0.37; werewolf 0.38-0.53; pyre
0.2-0.35. Comparison `P7A<P7.lopsided` (confidence 0.6).

**PYS6.** The Moonsage became the Centaurs' informant against a dressed Phoenix; a Stalking Horse is a second
vote-seeker on the opposite team. Risk: the decoy is too strong (a wolf-side decoy won 11 of 12 uses at 5 players).
Registered (0.45): liveShare 0.3-0.55; lopsidedShare 0.2-0.42; centaur 0.3-0.45; werewolf 0.22-0.4; pyre 0.2-0.38.
Comparison `PYS6>PY6.werewolf` (0.65). (PYH6, its sister deck with the Hollow Sage, is HS6 above.)

**HC6.** Every claim has a twin: two Sages, two Centaurs, each shadowed by a wolf card that counts as a Werewolf, and a
pack Werewolf whose Centaur claim the table cannot compute. Registered (0.45): liveShare 0.3-0.55; lopsidedShare
0.3-0.55; centaur 0.55-0.75; werewolf 0.25-0.45.

**HU6 and G7.** The owner's communications-interrupt family. Both were blocked on 22 Nov because a Hush cut dropped an
AI player for good; the shim fix was verified that day and again on 9 Dec (results/cr15-hush-2026-12-09.md). HU6 adds
`bloodPriceCondemned` (three wolf-team cards in nine, R6-1). Registered (0.4 each): liveShare 0.35-0.6; lopsidedShare
0.25-0.5; centaur 0.5-0.7; werewolf 0.3-0.5.

**MH8 and MC8.** Mirror Hall (M1H) went Centaurs 18 of 20 in fixed scenarios: a first-hand Sage read on a wolf won 18
of 20 replays. Its natural deals were never played, so it enters as the control. MC8 is the round-2 deck that never
ran: a Mirage in place of one Werewolf, so the pack can disguise a card and a Sage read is no longer proof.
Registered MH8 (0.5): liveShare 0.25-0.5; lopsidedShare 0.35-0.6; centaur 0.6-0.8; werewolf 0.2-0.4. MC8 (0.45):
liveShare 0.35-0.6; lopsidedShare 0.25-0.5; centaur 0.5-0.7; werewolf 0.3-0.5. Comparison `MC8>MH8.werewolf` (0.65).

**PW6, TL8, NP8** wait for three proposed cards (in the JSON's `proposedRoles`), each a 22 Nov request:
- **Prowler** (`prowler`, Werewolf team, tier 1): the Latecomer's twin. Late in the night, after every look, it must
  swap its card blind with a player's, so "someone took the card after your looks" is a story both teams can tell
  (R6-7: two honest looks at an unmoved wolf went 3-0 and 5-0).
- **Tattered Lure** (`tatteredlure`, Pyre, tier 2): a Lure whose dress fools only the first look at the card, so two
  looks at the Phoenix disagree (R8-4: the dressed-Phoenix frame swept 5-0 at 8 players).
- **Night Pickpocket** (`nightpickpocket`, Werewolf team, tier 1): passes as a Pickpocket, so a wolf-side player can
  truthfully describe a real swap (R8-6: a self-incriminating Spooker could not carry a counter-story).

Three proposed rules join `dealFloor` and `strawPoll`: **`lureAfterEmber`** (the Lure acts after the Ember-Carrier and
dresses the card on its new seat, players-7 L10), **`sentryWitness`** (the Sentry learns "moved" for every seat a
visible rotation touched, R5-2) and **`sentryOneNeighbour`** (the Sentry reports its own card and one chosen
neighbour, R7-R2; only if P7A does not stop the moved-wolf confessions). The deck half of R5-2 is now an L0 check:
`sim/research/roster-candidates.ts` rejects a deck with two or more blind movers (Spooker, Drover, Pickpocket,
Latecomer, Prowler, Night Pickpocket) and no Sentry.

Not turned into candidates: R6-6 (longer dusk) is superseded, because gym draws use a random-target night and dusk
150 s; R7-R3 (no lone Herder at 7) is already an L0 check; the Grey Herder stays in `shared/roles.ts` but in no
candidate (its prediction was falsified, and a legal card that no preset deals costs nothing); R8-3 (census wording
leaks) is prompt text, not a roster, and stays open in CR-24.

## 7. How the gym should use this

- **Controls first.** LP5, PY6, P7 and P8 are the built-in decks. Their liveShare and lopsidedShare on the gym's
  harness are the baseline every other number is read against; earlier results came from other harnesses and are not
  pooled.
- **Paired draws.** Run a control and its one-card variants on the same `dealSeed` and night seed. The decks differ
  in one card, so most of the deal is shared and a difference in outcome is easier to attribute.
- **Priority order.** Priority 1 ready candidates: LP5, GP5, PY6, MP6, P7, CH7, P8, EM8. Priority 2 next, then the
  two-team probes and the 9 and 10 player decks.
- **What would falsify the framework as a whole.** Seven comparisons against a control are registered for ready
  candidates (GP5, MP5, MP6, GP6, CH7, EM7 and EM8 above; CH8 and GP9 are two more of the same kind). If the one-card
  variants do not move the metric in the predicted direction in at least 4 of the 7, the variance framework of section
  2 is not predictive, and candidates should come from search rather than from this reasoning.
- **Build order for the proposed roles.** Apprentice, Bellwether, Whelp and the Outrider with its twin first (built
  9 Dec: SP5 and SP6 are now ready, WS7 needs only the Ash Warden): they are tier 1, and each targets a different
  variance source. Then the Ash Warden
  and Tinder (the Pyre's vote and its decoy), then the Changeling and Hackles.
- **What the pre-screen cannot see.** Copiers and movers change the classes after the deal. A Gleaner or Echo draw
  should have its night fingerprint checked on replay before its games are counted.

## 8. First games

Day-replay games on LP5, GP5 and MP5 started on 9 Dec 2026 in the roster-candidates thread (Opus and Sonnet seats,
natural draws replayed with the night fixed). Results will be added in
docs/research/results/roster-candidates-run1.md.

## 9. Four cards chosen for effect per word (23 Dec 2026, built)

The owner asked for roles that are quick to say. Each card below adds one idea in one or two sentences and answers a
finding from the 9 Dec games. None has been played. All are in the extended library until they earn a place.

| Card | Rule in short | What it is for | Prediction |
|---|---|---|---|
| Pale Foal | A Werewolf of the pack; every look shows a Foal | A true read of a lone wolf no longer ends the game (V3). It asks nothing of its player at night, unlike the Mirage | Werewolf share up 3 to 8 points against the same deck with a plain Werewolf |
| Assayer | Are these two players on one team? | Information in every deal that never convicts alone (V2). It is the Augur of section 5 | Fewer lopsided draws than the Sage or a blind mover gives |
| Scapegoat | Its fall never counts in the Blood Price | Breaks the parity bloc (V4) without protecting anyone: alone, its fall still loses | Centaur share up 3 to 6 points at 6 players |
| Firefly | Wins with the Pyre, sees a centre card, knows no Phoenix | A third Pyre card for 7 to 9 players that does not add a third informed vote | Pyre share down 10 to 20 points against P7 and P8 |

The Augur and the Moth of the first draft carry other names because those ids belonged to retired cards, which old
saved presets may still list.

Considered and not built:

- **Hitching Post** (Centaur: one player's card cannot be moved tonight). It mostly undoes other cards' fun, and nobody
  would notice when it worked.
- **Crier** (Centaur: at dawn everyone learns one player's team). A public true fact settles the draw before anyone
  speaks.
- **A Phoenix that burns only if someone outside the Pyre voted for it.** It fixes the same lean as the Firefly but adds
  an exception to a core rule that every player must learn. Kept in reserve.

## 10. Duplicate claims (23 Dec 2026, after 145 games)

Replays of one night ended differently in only 38% of pairs, against 55% on 9 Dec. The gym lead's reading of the games:
the Centaurs solve the table by counting, because every role has one copy and any false claim is contradicted at once.
Twelve rosters (DF5, DS5, KF5, DF6, DF7, SF7, HF7, QF7, DF8, DS8, DP8, PD8) test the answer. All but KF5 and SF7
hold two copies of the Foal or the Sage. KF5 swaps the Lure for a plain Kindler, and SF7 pairs the Spooker and Drover
with a Pale Foal. The clean tests are DF5 and DS5 against PF5,
DF8 and DS8 against LE8, and DP8 against P8, one card each. Prediction: duplicates raise the flip rate by 10 to 20
points and cost the Centaurs 3 to 8 points of win share. If the flip rate does not move, counting was not what decided
the day.

The predictors' reading of 118 replayed draws adds a rival cause: the winner repeats when the table accuses the same
person again (86% same winner, against 24% when the top suspect changes), and a dealt Sentry goes with fewer flips.
DF5, DS5 and DF8 all drop the Sentry, so NS5 and NS8 drop it without adding a copy. If they flip as often as those
three, the Sentry is the cause and not the second copy.

## 11. Two plainer rivals for primary cards (23 Dec 2026, after 251 games)

The two primary cards that shift the result most when dealt are the Lure (Centaurs down 30 points, standard error 7)
and the Sentry (Centaurs up 26, standard error 9). Each gets a rival with a new id, so that the Lure and Sentry games
already played still count and the recommended presets do not change:

- **Brander** (Kindler): the chosen card looks like a Werewolf. The Lure's player also names a role. Gym nights pick
  targets at random, so a gym Lure mostly shows an arbitrary role; the Brander's disguise always matters.
- **Picket** (Centaur): learns how many cards moved among its three, not which.

BR5, BR7 and BR8 swap the Lure for the Brander in PF5, PY7 and LE8. PK5 and PK8 swap the Sentry for the Picket in PF5
and LE8. Predictions: the Brander moves 5 to 10 points from the Centaurs to the Pyre, which is winning less than its
share tonight; the Picket takes about 5 from the Centaurs. Either replaces its primary card only if its rosters are at
least as balanced as the originals over 16 or more games each, and if Chris agrees, because presets would change.

## 12. The Pyre is missing, not weak (23 Dec 2026, after about 270 games)

In 152 games at 6 to 8 seats with two Pyre cards, the Pyre won 22 of the 72 where players held both a Phoenix and a
Kindler (31%), and 9 of the other 80 (11%). Both cards were held in only 47% of games. So the Pyre's low share comes
mostly from the deal, and a stronger Pyre card would tilt the games it already contests.

- **Stoker** (Kindler): if a Phoenix lies in the centre, it must swap it with another player's card. The new holder is
  not told. Any game with a Stoker therefore starts the day with a Phoenix in play.
- SM6, SM7 and SM8 swap the Lure for the Stoker in PY6, AS7 and LE8 and require the Stoker to be dealt to a player
  (`mustDeal`), so both halves of the Pyre are there every game. SK8 makes the card change alone.

Predictions: the Pyre wins 28 to 35% in SM6, SM7 and SM8, and 22 to 28% in SK8. If the SM decks stay under 20% over 16
games each, presence was not the cause.

## 13. The three One Night swappers (23 Dec 2026)

Chris asked for our equivalents of One Night's Robber (Cutpurse), Witch (Ostler) and Troublemaker (Wrangler) to follow
its logic exactly, and for the change to be part of the search. All three may now decline. Only two older decks held any
of them (G7 and HU6 were the only matches among the rosters on file), so each gets decks one card away from a leading one:

- Wrangler: TW5 (PF5), TW6 (PY6), TW8 (LE8), TP8 (P8), TD6 (DF6).
- Ostler: TO5 (PF5), TO8 (LE8), TS6 (AS6), TD8 (DF8), TM7 (SM7).
- Cutpurse: CU5 (PF5), CU6 (AS6), CU7 (SM7), CU8 (LE8), CD8 (DF8), each in place of the Rustler.
- All three: CA5 (PF5) and CA8 (SM8).
- TA5, TA6 and TA8 hold the Ostler and Wrangler beside the Rustler. They were built on the mistaken belief that the
  Rustler was the Robber.

Predictions: a declined swap is one more thing a player can truthfully or falsely claim, so these decks should flip a
little more often than their parents. The Cutpurse decks should cost the Centaurs 2 to 6 points, because the Rustler
always sees a card and the Cutpurse sees one only by trading its own.

## 14. After 625 games: two Foals, and homes for the unplayed primaries (23 Dec 2026)

- **Two Foals look right, two Sages do not.** DF5, DF8 and DP8 flipped 17.3 of 27 replay pairs (64%), against 21.8 of
  51 (43%) for PF5, LE8 and P8. The gap is about 21 points with a standard error near 12, so it is likely but not
  settled. NS5 and NS8, which drop the Sentry without a second Foal, flipped 6.3 of 13. DS5 and DS8 flipped 4.3 of 10.
- **The Stoker helps less than predicted.** The Pyre won 13 of 56 in SM6, SM7 and SM8 (23%), against 4 of 38 (11%) in
  their parents. The forecast was 28 to 35%. The Werewolves gained as well, and win about half.
- **The Brander holds up at five.** BR5 is 48/28/28 over 25 games. The Centaurs rose, where a fall was predicted.

SD8 and SD7 join the Stoker to two Foals, and BD8 and BD5 join the Brander to them. GS8, ZD8, KD8, MD8 and UD8 put
the Herder, Stray Herder, Spooker, Drover, Kindler, Mirage and Hush into DF8, the most even deck, because the primary
set is judged by how many balanced decks each card fits. Predictions: SD8 26 to 32% for every team; the Brander decks
within 8 points of their parents for every team; GS8 and ZD8 balanced, and MD8 and UD8 leaning to the Werewolves.

## 15. After 1,117 games (23 Dec 2026)

- **The two-Foal effect shrank.** DF5, DF8 and DP8 flip 30 of 52 pairs (58%), against 23.8 of 55 (43%) in their parents:
  a gap of 14 points, standard error about 10. The later two-Foal decks (BD5, BD8, SD7, SD8, CD8) flip 27.1 of 58
  (47%). DF8 itself fell from 36/36/27 over 22 games to 45/39/16 over 38, while DF5 is 42/29/29 over 48.
- **The Stoker does not fix the Pyre.** The Pyre wins 32 of 140 (23%) in SM6, SM7, SM8, SD7, SD8 and CA8, which is the
  average of all decks. SD8 and CA8 are balanced for other reasons.
- **The Brander works at five seats and fails at eight.** Pyre 15 of 45 in BR5 and BD5, 2 of 29 in BR8 and BD8.
- **The One Night swappers fit.** CD8, CA8, CA5, TW5 and TS6 all have a 75% or better chance of being balanced. A dealt
  Cutpurse goes with 13 more points of flips (p = 0.07).
- **Seven seats has no good deck.** The best chance is 45% (PY7, TM7). CA7, CD7, CP7 and TS7 carry the swappers there.

## 16. Where the 23 December run ended (1,122 games)

"Balanced" is the chance given by the scoreboard. All of these are AI games with random nights, and the best of 67 noisy
decks flatter themselves, so confirm the leaders on fresh draws before making one a preset.

- **Best decks.** Five seats: DF5 (48 games, 94%), PF5 (41, 96%), CA5 (36, 76%), TW5 (24, 76%). Six: AS6 (26, 82%), TS6
  (16, 75%). Eight: P8 (41, 91%), CA8 (44, 88%), SD8 (19, 82%), CD8 (35, 76%). Seven: none.
- **Cards that earned a place.** Pale Foal, which is in all four of the five-seat decks above; and the
  Cutpurse, Ostler and Wrangler, alone and together. They are candidates for the primary library.
- **Useful in one place.** Assayer (AS6 good, AS7 bad), Stoker (good only beside two Foals or the swappers), Brander
  (good at five seats, bad at eight).
- **No case yet.** Picket, Scapegoat, Firefly.
- **Primary cards still without a balanced home.** Herder, Stray Herder, Kindler, Mirage and Hush (about 10 to 30 deals
  each); Spooker and Drover have no games.

Next run: play CA7, CD7, CP7 and TS7 first, since no seven-seat deck works; then ZD8, GS8 and MD8 for the primary cards;
then confirm DF5, CA8 and CD8 on fresh draws.

## 17. Seven rosters for run 3 (24 Dec 2026)

Existing cards only, each next to a deck of campaign gbo2. Not played yet.

| Roster | Change | Tests |
| --- | --- | --- |
| PA7 | CD7, Werewolf -> Pale Foal | whether the Pale Foal does at seven seats what it does at five |
| MI7 | TS7, Werewolf -> Mirage | a home for the Mirage; honest looks that disagree |
| SP7 | TS7, Moonsage -> Spooker | a home for the Spooker; an imposter that must invent its night (skill) |
| HD7 | TS7, Moonsage -> Stray Herder, Ostler -> Herder (GS8 without the Echo) | homes for both Herders; one number that several players can check (skill) |
| AF7 | TS7, Ostler -> Assayer (AS7, Sentry -> Foal) | whether the Assayer rewards reasoning at seven seats (skill) |
| DR5 | DF5, Foal -> Drover (TW5, Wrangler -> Drover) | a home for the Drover |
| KE8 | P8, Ember-Carrier -> Kindler | a home for the Kindler |

Predictions: SP7, HD7 and AF7 have more sway than TS7, because their imposter has to state something that others can
check, or that a second source contradicts. Wrong if they do not beat TS7 by 10 points of sway over 24 skewed games each.

## 18. Two cards that give the talk something to find (24 Dec 2026, built, not played)

- **Blinkered Sage** (wolf ally): looks like a Sage but reads no card. A Moonsage can simply tell the truth about its
  night; this card has to invent one, so its story can be caught. It differs from the Moonsage in that alone.
- **Show Pony** (Centaur): learns how many other players looked at the card in front of it. It checks claims of looks, a
  mirror's included: three claims and a count of two means a liar; a count that nobody claims means a hidden look.

| Roster | Change | Tests |
| --- | --- | --- |
| BL7 | TS7, Moonsage -> Blinkered Sage | whether a true mirror blunts skill |
| BL6 | AS6, Moonsage -> Blinkered Sage | the same at six seats |
| SH7 | TS7, Ostler -> Show Pony | whether checkable looks reward skill, the mirror still in play |
| SB7 | both changes to TS7 | the two together |

Predictions: Centaurs win 3 to 10 points more in BL7 and BL6 than in their parents, and sway is higher by 10 points or
more. The mirror worry is wrong if BL7 and BL6 together show no more sway than TS7 and AS6 over 24 skewed games each.
