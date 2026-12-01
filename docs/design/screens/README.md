# Screens

Screenshots of the main interfaces, taken from the `develop` checkout (commit a9647ee) against a local backend, at
2× device scale: `-desktop` is 1440×900, `-phone` is 390×844. All from one scripted six-seat game at a play-test
table (plus one short second round for 3j).

- **Deck**: the built-in "Pyre Six" preset loaded, then Phoenix, Lure, Pickpocket and one Werewolf taken out and a second
  Rustler, a Glamour, an Echo and a Sentry added: Werewolf, Glamour, Sage, Moonsage, Rustler ×2, Echo, Centaur, Sentry.
- **Deal** (fixed): Ann (host) Werewolf, Bo Sage, Cy Rustler, Di Echo, Ed Glamour, Fay Rustler; centre Moonsage, Centaur, Sentry.
- **Night seed** 1, **night noise** 20%, default night order for the game (the custom order in 1k to 1p was reset before dealing).
  Scenario id 197d90c883433fc9.
- **Plans**: Bo reads Ed. Cy peeks at Bo, then "if I see Werewolf, Moonsage or Glamour keep mine, otherwise trade". Di copies Bo,
  then reads "at random". Ed glamours "at random, not my group" as a Centaur. Fay peeks at Di and leaves her trade open
  (decided at random: she trades). Fay's peek is the one noisy look (told Sage, true Echo). Fay does not vote (random vote).
- **Theme**: the app switches to its night theme during planning. The night shots are forced to the day (parchment) theme
  by setting `data-theme` in the page, so the set reads as one; `2a` and `2n` show the real night theme.
- The header's account avatar reads "D" on every seat: all seats are development users.

## 0. Lobby and sign-in

Contact sheet (desktop): [`sheet-0-lobby-sign-in.webp`](sheet-0-lobby-sign-in.webp)

| File | Shows |
|---|---|
| [`0a-lobby-seated-table-desktop.webp`](0a-lobby-seated-table-desktop.webp) · [`0a-lobby-seated-table-phone.webp`](0a-lobby-seated-table-phone.webp) | The seated table in the lobby, side panel hidden: six seats, the deck fanned in the centre, the night-order strip above. |
| [`0b-lobby-table-and-chat-desktop.webp`](0b-lobby-table-and-chat-desktop.webp) · [`0b-lobby-table-and-chat-phone.webp`](0b-lobby-table-and-chat-phone.webp) | The lobby with the Table talk tab open. |
| [`0c-sign-in-desktop.webp`](0c-sign-in-desktop.webp) · [`0c-sign-in-phone.webp`](0c-sign-in-phone.webp) | The sign-in screen (local backend: Google button plus the development-user button). |

## 1. Game configuration

Contact sheet (desktop): [`sheet-1-game-configuration.webp`](sheet-1-game-configuration.webp)

| File | Shows |
|---|---|
| [`1a-setup-host-presets-centre-desktop.webp`](1a-setup-host-presets-centre-desktop.webp) · [`1a-setup-host-presets-centre-phone.webp`](1a-setup-host-presets-centre-phone.webp) | Host setup, top: play-test note, Presets control (Pyre Six, built-in, modified), centre-card count, deck meter. |
| [`1b-setup-host-deck-primary-library-desktop.webp`](1b-setup-host-deck-primary-library-desktop.webp) · [`1b-setup-host-deck-primary-library-phone.webp`](1b-setup-host-deck-primary-library-phone.webp) | Host setup: deck builder, primary library, Werewolf team with role cards and steppers. |
| [`1c-setup-host-deck-role-cards-desktop.webp`](1c-setup-host-deck-role-cards-desktop.webp) · [`1c-setup-host-deck-role-cards-phone.webp`](1c-setup-host-deck-role-cards-phone.webp) | Host setup: Centaur team role cards, two Rustlers in the deck. |
| [`1d-setup-host-full-library-desktop.webp`](1d-setup-host-full-library-desktop.webp) · [`1d-setup-host-full-library-phone.webp`](1d-setup-host-full-library-phone.webp) | Host setup with "Show full library" on: the extended-library cards under each team. |
| [`1e-setup-host-table-rules-desktop.webp`](1e-setup-host-table-rules-desktop.webp) · [`1e-setup-host-table-rules-phone.webp`](1e-setup-host-table-rules-phone.webp) | Host setup: the Table rules list (switches, choices). |
| [`1f-setup-host-noise-and-timers-desktop.webp`](1f-setup-host-noise-and-timers-desktop.webp) · [`1f-setup-host-noise-and-timers-phone.webp`](1f-setup-host-noise-and-timers-phone.webp) | Host setup: Night noise at 20% (changed), "Reveal the order within a stack" off, and the three timers. |
| [`1g-setup-host-advanced-entry-fix-deal-desktop.webp`](1g-setup-host-advanced-entry-fix-deal-desktop.webp) · [`1g-setup-host-advanced-entry-fix-deal-phone.webp`](1g-setup-host-advanced-entry-fix-deal-phone.webp) | Host setup: the "Advanced configuration…" entry and the play-test "Fix the next deal" form. |
| [`1h-setup-host-roster-desktop.webp`](1h-setup-host-roster-desktop.webp) · [`1h-setup-host-roster-phone.webp`](1h-setup-host-roster-phone.webp) | Host setup, bottom: the roster ("At the table") with presence, Rename/Remove, invite link, add bot. |
| [`1i-presets-dialog-desktop.webp`](1i-presets-dialog-desktop.webp) · [`1i-presets-dialog-phone.webp`](1i-presets-dialog-phone.webp) | The Presets dialog ("Manage…"): my presets, the built-ins with Load / Copy / Share. |
| [`1j-advanced-night-order-default-desktop.webp`](1j-advanced-night-order-default-desktop.webp) · [`1j-advanced-night-order-default-phone.webp`](1j-advanced-night-order-default-phone.webp) | Advanced configuration, host: night-order editor in the default order, with the stack "Read a card ×2" and the group "The pack wakes ×2". |
| [`1k-advanced-night-order-custom-desktop.webp`](1k-advanced-night-order-custom-desktop.webp) · [`1k-advanced-night-order-custom-phone.webp`](1k-advanced-night-order-custom-phone.webp) | Advanced configuration, host: "Read a card" (a stack) moved before "Cast a glamour", which now carries a warning; "Peek and trade" unpacked. |
| [`1l-advanced-night-order-stack-warning-unpacked-desktop.webp`](1l-advanced-night-order-stack-warning-unpacked-desktop.webp) · [`1l-advanced-night-order-stack-warning-unpacked-phone.webp`](1l-advanced-night-order-stack-warning-unpacked-phone.webp) | Advanced configuration, host, scrolled: the stack, the warning row, the two unpacked "Peek and trade" copies (Re-stack) and Reset. |
| [`1m-setup-guest-read-only-desktop.webp`](1m-setup-guest-read-only-desktop.webp) · [`1m-setup-guest-read-only-phone.webp`](1m-setup-guest-read-only-phone.webp) | Guest setup, read only: presets status with "custom night order", no load control, "Waiting for the host to start". |
| [`1n-setup-guest-deck-desktop.webp`](1n-setup-guest-deck-desktop.webp) · [`1n-setup-guest-deck-phone.webp`](1n-setup-guest-deck-phone.webp) | Guest setup: the deck as a read-only list (×n counts, only cards in the deck). |
| [`1o-setup-guest-rules-timers-desktop.webp`](1o-setup-guest-rules-timers-desktop.webp) · [`1o-setup-guest-rules-timers-phone.webp`](1o-setup-guest-rules-timers-phone.webp) | Guest setup: rules and timers, disabled. |
| [`1p-advanced-guest-read-only-desktop.webp`](1p-advanced-guest-read-only-desktop.webp) · [`1p-advanced-guest-read-only-phone.webp`](1p-advanced-guest-read-only-phone.webp) | Advanced configuration as a guest: the same order and warning, no handles or buttons. |

## 2. Night decisions

Contact sheet (desktop): [`sheet-2-night-decisions.webp`](sheet-2-night-decisions.webp)

| File | Shows |
|---|---|
| [`2a-night-sage-planning-night-theme-desktop.webp`](2a-night-sage-planning-night-theme-desktop.webp) · [`2a-night-sage-planning-night-theme-phone.webp`](2a-night-sage-planning-night-theme-phone.webp) | Night planning as the app really shows it (night theme): the Sage, nothing set. Every other night shot below is the same screen forced to the day theme. |
| [`2b-night-sage-planning-desktop.webp`](2b-night-sage-planning-desktop.webp) · [`2b-night-sage-planning-phone.webp`](2b-night-sage-planning-phone.webp) | Planning, a simple character (Sage): card, noise note, status "Write your night rules", one step "Left to chance". |
| [`2b2-night-sage-planning-step-phone.webp`](2b2-night-sage-planning-step-phone.webp) | Phone: the Sage's one step after the rule is set (scrolled to the step). |
| [`2c-night-sage-rule-set-desktop.webp`](2c-night-sage-rule-set-desktop.webp) · [`2c-night-sage-rule-set-phone.webp`](2c-night-sage-rule-set-phone.webp) | The Sage's rule set: Ed chosen in the panel and on the table, "A rule for every outcome". |
| [`2d-night-rustler-planning-desktop.webp`](2d-night-rustler-planning-desktop.webp) · [`2d-night-rustler-planning-phone.webp`](2d-night-rustler-planning-phone.webp) | Planning, the Rustler (two steps: peek, then trade or keep), nothing set. |
| [`2e-night-rustler-conditional-rule-editing-desktop.webp`](2e-night-rustler-conditional-rule-editing-desktop.webp) · [`2e-night-rustler-conditional-rule-editing-phone.webp`](2e-night-rustler-conditional-rule-editing-phone.webp) | The Rustler's conditional rule being edited: "If I see" Werewolf/Moonsage/Glamour then Keep mine; Otherwise still open ("Partly set"). |
| [`2f-night-rustler-conditional-rule-set-desktop.webp`](2f-night-rustler-conditional-rule-set-desktop.webp) · [`2f-night-rustler-conditional-rule-set-phone.webp`](2f-night-rustler-conditional-rule-set-phone.webp) | The conditional rule complete: Otherwise → Trade, "Rule set". |
| [`2f2-night-rustler-conditional-otherwise-phone.webp`](2f2-night-rustler-conditional-otherwise-phone.webp) | Phone: the Otherwise row and "+ If I see" chips of the conditional rule. |
| [`2g-night-rustler-both-steps-desktop.webp`](2g-night-rustler-both-steps-desktop.webp) · [`2g-night-rustler-both-steps-phone.webp`](2g-night-rustler-both-steps-phone.webp) | The Rustler's two steps together: peek at Bo, then the conditional trade. |
| [`2h-night-echo-choose-what-to-copy-desktop.webp`](2h-night-echo-choose-what-to-copy-desktop.webp) · [`2h-night-echo-choose-what-to-copy-phone.webp`](2h-night-echo-choose-what-to-copy-phone.webp) | The copier (Echo) before copying: "Choose what to copy", step marked "Choose now". |
| [`2i-night-echo-copied-sage-desktop.webp`](2i-night-echo-copied-sage-desktop.webp) · [`2i-night-echo-copied-sage-phone.webp`](2i-night-echo-copied-sage-phone.webp) | The Echo after copying Bo: copy step Done with the Sage shown, then "You became the Sage" with that card's step left to chance. |
| [`2j-night-echo-copied-sage-rules-desktop.webp`](2j-night-echo-copied-sage-rules-desktop.webp) · [`2j-night-echo-copied-sage-rules-phone.webp`](2j-night-echo-copied-sage-rules-phone.webp) | The copied character's rule set with a target rule: "At random". |
| [`2j2-night-echo-copied-sage-target-rule-phone.webp`](2j2-night-echo-copied-sage-target-rule-phone.webp) | Phone: the copied Sage's targets and the "At random" rule. |
| [`2k-night-glamour-pack-and-own-action-desktop.webp`](2k-night-glamour-pack-and-own-action-desktop.webp) · [`2k-night-glamour-pack-and-own-action-phone.webp`](2k-night-glamour-pack-and-own-action-phone.webp) | A pack member (Glamour): the group action "Meet the pack" (Automatic) and its own "Cast a glamour" step. |
| [`2k2-night-glamour-pack-step-phone.webp`](2k2-night-glamour-pack-step-phone.webp) | Phone: the Glamour's group step and own step. |
| [`2k3-night-glamour-own-step-phone.webp`](2k3-night-glamour-own-step-phone.webp) | Phone: "Cast a glamour" before a rule: players, centre cards, "At random", "At random, not my group". |
| [`2l-night-glamour-target-rule-set-desktop.webp`](2l-night-glamour-target-rule-set-desktop.webp) · [`2l-night-glamour-target-rule-set-phone.webp`](2l-night-glamour-target-rule-set-phone.webp) | The Glamour's rule set: "At random, not my group", naming Centaur. |
| [`2l2-night-glamour-name-a-role-phone.webp`](2l2-night-glamour-name-a-role-phone.webp) | Phone: the "and name a role" chips of the Glamour's step. |
| [`2m-night-ready-waiting-desktop.webp`](2m-night-ready-waiting-desktop.webp) · [`2m-night-ready-waiting-phone.webp`](2m-night-ready-waiting-phone.webp) | Ready and waiting: "You are ready", the planning countdown on the table and in the track, "Not ready after all". |
| [`2n-night-ready-waiting-night-theme-desktop.webp`](2n-night-ready-waiting-night-theme-desktop.webp) · [`2n-night-ready-waiting-night-theme-phone.webp`](2n-night-ready-waiting-night-theme-phone.webp) | The same ready state in the app's real night theme. |
| [`2o-night-host-werewolf-playtest-view-desktop.webp`](2o-night-host-werewolf-playtest-view-desktop.webp) · [`2o-night-host-werewolf-playtest-view-phone.webp`](2o-night-host-werewolf-playtest-view-phone.webp) | The host (Werewolf) during planning at a play-test table: every seat's dealt card is tagged; the conditional step "Alone: scent a player" is offered. |

## 3. Night information during discussion

Contact sheet (desktop): [`sheet-3-night-information-during-discussion.webp`](sheet-3-night-information-during-discussion.webp)

| File | Shows |
|---|---|
| [`3a-day-sage-your-day-desktop.webp`](3a-day-sage-your-day-desktop.webp) · [`3a-day-sage-your-day-phone.webp`](3a-day-sage-your-day-phone.webp) | Day, the Sage: the table with the pin "Saw Glamour" on Ed, the Discussion box, the personal timeline (one entry) and the table's warnings. |
| [`3c-day-sage-whole-night-desktop.webp`](3c-day-sage-whole-night-desktop.webp) · [`3c-day-sage-whole-night-phone.webp`](3c-day-sage-whole-night-phone.webp) | The Sage's timeline expanded to the whole night (8 entries), own look at entry 5. |
| [`3e-day-table-talk-desktop.webp`](3e-day-table-talk-desktop.webp) · [`3e-day-table-talk-phone.webp`](3e-day-table-talk-phone.webp) | Day: the table with a speech bubble and the Table talk tab with the discussion. |
| [`3f-day-rustler-timeline-instance-hidden-desktop.webp`](3f-day-rustler-timeline-instance-hidden-desktop.webp) · [`3f-day-rustler-timeline-instance-hidden-phone.webp`](3f-day-rustler-timeline-instance-hidden-phone.webp) | Day, a Rustler in the stack "Peek and trade ×2" with "Reveal the order within a stack" OFF: look and swap, no place in the stack. |
| [`3g-day-echo-timeline-desktop.webp`](3g-day-echo-timeline-desktop.webp) · [`3g-day-echo-timeline-phone.webp`](3g-day-echo-timeline-phone.webp) | Day, the Echo: the copy at entry 1 and the copied Sage's look at entry 5. |
| [`3h-day-glamour-timeline-desktop.webp`](3h-day-glamour-timeline-desktop.webp) · [`3h-day-glamour-timeline-phone.webp`](3h-day-glamour-timeline-phone.webp) | Day, the Glamour: the pack and census at entry 2, the disguise at entry 4. |
| [`3i-day-host-playtest-view-desktop.webp`](3i-day-host-playtest-view-desktop.webp) · [`3i-day-host-playtest-view-phone.webp`](3i-day-host-playtest-view-phone.webp) | Day, the host's play-test view (dealt cards tagged on every seat, "End the discussion now"). |
| [`3j-day-rustler-timeline-instance-revealed-desktop.webp`](3j-day-rustler-timeline-instance-revealed-desktop.webp) · [`3j-day-rustler-timeline-instance-revealed-phone.webp`](3j-day-rustler-timeline-instance-revealed-phone.webp) | The same Rustler seat in a second short round with the rule ON: "you acted 2nd of 2" beside the entry. |

## 4. Voting

Contact sheet (desktop): [`sheet-4-voting.webp`](sheet-4-voting.webp)

| File | Shows |
|---|---|
| [`4a-vote-before-desktop.webp`](4a-vote-before-desktop.webp) · [`4a-vote-before-phone.webp`](4a-vote-before-phone.webp) | The vote before voting: countdown, "You have not voted", "Choose from a list". |
| [`4b-vote-cast-desktop.webp`](4b-vote-cast-desktop.webp) · [`4b-vote-cast-phone.webp`](4b-vote-cast-phone.webp) | After voting: the arrow to Ed, "Your vote" on the seat, "You vote to eliminate Ed". |
| [`4c-vote-others-voted-desktop.webp`](4c-vote-others-voted-desktop.webp) · [`4c-vote-others-voted-phone.webp`](4c-vote-others-voted-phone.webp) | The vote with 5 of 6 voted: "voted" marks on the seats, one seat still out. |

## 5. Outcome

Contact sheet (desktop): [`sheet-5-outcome.webp`](sheet-5-outcome.webp)

| File | Shows |
|---|---|
| [`5a-result-verdict-desktop.webp`](5a-result-verdict-desktop.webp) · [`5a-result-verdict-phone.webp`](5a-result-verdict-phone.webp) | Result: "The Centaurs win", You won, why; the table with every card revealed, vote arrows, Eliminated stamp, "Random vote" on Fay. |
| [`5b-result-how-decided-desktop.webp`](5b-result-how-decided-desktop.webp) · [`5b-result-how-decided-phone.webp`](5b-result-how-decided-phone.webp) | Result: "How it was decided" (votes, with "Voted at random (not in time): Fay") and the start of Every seat. |
| [`5c-result-every-seat-1-desktop.webp`](5c-result-every-seat-1-desktop.webp) · [`5c-result-every-seat-1-phone.webp`](5c-result-every-seat-1-phone.webp) | Result: Every seat, first rows (dealt → became → ended holding, team, votes). |
| [`5d-result-every-seat-2-desktop.webp`](5d-result-every-seat-2-desktop.webp) · [`5d-result-every-seat-2-phone.webp`](5d-result-every-seat-2-phone.webp) | Result: Every seat, the Echo, the eliminated Glamour and Fay's "did not vote in time: voted at random for Cy". |
| [`5e-result-every-seat-3-desktop.webp`](5e-result-every-seat-3-desktop.webp) · [`5e-result-every-seat-3-phone.webp`](5e-result-every-seat-3-phone.webp) | Result: the centre at the end, seeds and scenario id, start of the night log with the noise note. |
| [`5e2-result-every-seat-4-phone.webp`](5e2-result-every-seat-4-phone.webp) | Phone: Fay's row with the random vote, and the centre at the end. |
| [`5f-result-night-log-1-desktop.webp`](5f-result-night-log-1-desktop.webp) · [`5f-result-night-log-1-phone.webp`](5f-result-night-log-1-phone.webp) | Result: "What happened in the night", entries 1 to 7 in the order they ran. |
| [`5g-result-night-log-2-desktop.webp`](5g-result-night-log-2-desktop.webp) · [`5g-result-night-log-2-phone.webp`](5g-result-night-log-2-phone.webp) | Result: the log's "Peek and trade ×2": the Night noise look (told Sage / true Echo), "acted 1 of 2 / 2 of 2 in this stack", the forced move "random: no rule". |
| [`5h-result-night-log-3-phone.webp`](5h-result-night-log-3-phone.webp) | Phone: the log, "Cast a glamour" to "Peek and trade". |
| [`5i-result-night-log-4-phone.webp`](5i-result-night-log-4-phone.webp) | Phone: the log's stack entry with the noise tag and the forced move. |
| [`5i2-result-night-log-5-phone.webp`](5i2-result-night-log-5-phone.webp) | Phone: the end of the log. |
| [`5j-result-host-view-desktop.webp`](5j-result-host-view-desktop.webp) · [`5j-result-host-view-phone.webp`](5j-result-host-view-phone.webp) | Result as the host (a loser): "You lost", Play again enabled. |
| [`5k-result-table-desktop.webp`](5k-result-table-desktop.webp) · [`5k-result-table-phone.webp`](5k-result-table-phone.webp) | The result table alone, side panel hidden. |
