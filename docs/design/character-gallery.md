# The character gallery: how the roles are organised for browsing

The game has 84 characters built from about twenty kinds of night effect, three day powers and a handful of flags
(`shared/roles.ts`, `shared/nightActions.ts`). A deck builder does not think in those terms. They ask questions like
"what can swap its own card?", "who looks at the centre?", "which cards count as a Werewolf?", "what gets extra
votes?". The gallery answers those with **one set of tabs and four facets**.

Code: `shared/traits.ts` (the taxonomy, derived from the role data, tested in `shared/traits.test.ts`) and
`src/components/RoleBook.tsx` (the gallery overlay).

## The shape

| Control | Question it answers | Values |
|---|---|---|
| **Tabs** | Who does it win with? | All · Centaur · Werewolf · Pyre · Loner, plus "In this deck" |
| **At night it…** | What does its night do? | Sees · Learns who · Swaps · Deceives · Copies · Marks a player · Sleeps |
| **…touching** | Whose card does it act on? | Other players' cards · Its own card · The centre |
| **By day it…** | Does it do anything in the day? | Has extra vote power · Posts a sealed message · Acts in the day |
| **It is…** | What is it, whatever it does? | A Werewolf · In the pack · A shadow twin · Special when eliminated · Cannot be eliminated |

Twenty-one values in all, under five headings, each worded so that heading plus value reads as a sentence: "At night it
swaps, touching its own card". That is the whole vocabulary; there are no hidden tags.

### Why these dimensions

- **Team is the tab** because it is the first and most exclusive question (every card has exactly one team) and the
  deck is balanced team by team. Everything else is a filter, because a card can have several values.
- **Night is a verb and an object.** Every night effect is a verb (look, learn seats, swap, distort, adopt, mark)
  applied to a place (a player's card, the actor's own card, the centre). Splitting them gives 7 + 3 chips instead of
  ~20 combinations, and the user can still ask a precise question: the two are matched **on the same deed**, so "swaps
  · its own card" finds the Rustler and the Pickpocket (whose team can change) but not the Sentry (which only looks at
  its own card) or the Wrangler (which swaps other people's cards). "Sees · the centre" is "viewing the centre";
  "Swaps · the centre" is "interacting with the centre".
- **Deceives** gathers everything that makes a look or a report lie at night (glamour, mirage, lure, wisp, veil, fog,
  forged proclamations). It is a verb, not a trait, because it is something the card does to a target.
- **Day** is separate from night because it is a different moment of play with different tools: vote weight, seals
  (real or forged) and day powers (the Moon-Thief's swap, the Hush's cut).
- **"It is…"** holds identity that is not an action: counting as a Werewolf when eliminated (the thing the Centaurs
  hunt), waking with the pack, being a shadow twin (does what another role does, other team), and a special fate when
  eliminated (the Phoenix burns, a decoy wins for its team, an heir takes over). A future "cannot be eliminated" or
  "takes someone down with it" card belongs here (the `vote.protectsTarget` and `vote.takesTargetDown` flags already
  file there).

### What was left out on purpose

- **The library** (primary or extended) is not a facet: it stays the existing "Show full library" switch, shared with
  the deck builder. When filters hide extended matches, the gallery says how many and offers to show them.
- **Night phase** (opening, looks, moves…) is the night order's business, shown in the card's detail.
- **Information versus chaos** and similar strategic labels are judgements, not facts; the facets only state what a
  card does, so a new card is filed correctly without anyone deciding.
- Steps that only happen in some games (the lone wolf's scent, a step behind a table rule) do not file a card: a
  Werewolf is not "sees · other players' cards".

### How filters combine

Values within a facet are alternatives (Sees *or* Swaps); facets narrow each other (Swaps *and* a Werewolf). Each chip
shows how many cards it would leave if chosen, given everything else selected; a chip that would leave none is
dimmed. "Clear" resets every facet; the tab and search stay. The search also takes One Night Ultimate Werewolf role names
(`shared/onu.ts`), and shows such a match even while the extended library is hidden.

## The overlay

Opened from the deck section of the setup ("Browse the character gallery…"), the home page, the in-game roster and the
palette (`ui.showRoles`). It is the night order's kind of panel: a modal over the page, closed by Escape or Close.

- **Desktop:** facets in a left rail, the cards in a grid in the middle, the selected card in full on the right
  (`RoleDetail`, with its traits listed in the same words as the chips).
- **Phone:** full screen. The tabs scroll sideways; the facets fold behind a "Filters" button that shows how many are
  on; tapping a card opens its detail in place of the grid, with a Back button.
- **Adding to the deck** is one tap: for the host in the lobby, every card in the grid has − and + under it, and the
  detail pane has the same stepper. The header shows the deck's count against what the table needs ("9 / 11 · add 2
  more"), so the host can build the whole deck without leaving the gallery. Everyone else sees "×n in the deck".
