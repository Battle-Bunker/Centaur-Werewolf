# What Chris wants from Game Balance Optimisation

Read this before anything else in the module. It stands for every run until Chris changes it, so he never has to say it
again. The first section is his own words; do not edit it.

## His request, 23 December 2026

> Go to town running and improving the roster discovery engine using opus 5.6 for brainstorming role ideas and roster proposals and sonnet and opus 5.6 for players. We have double an ultimate weekly limit to use in 4.5h. You should conservatively estimate how many parallel simulations you could run within an ultimate weekly limit and then scale up the number rapidly until exhaustion of quota but such that you ensure a large number of simulations run to completion even while optimising for total simulations. Use as many threads as needed to avoid bottlenecks on compute resources.
>
> Also put work into improving existing roles to be more balanced and succinctly yet lucidly explained. If you can change the logic of a role slightly so it takes fewer words to explain intuitively and it remains balanced, that's an improvement. Maintain the virtue of succinctness of roles when adding or amending them.
> Improve the primary set of roles so that more of them can be included in more rosters that produce balanced (high dynamism) games.
>
> Set up systems for making predictions about the statistical profile of games and identifying what principles for making those predictions lead to success (via using independent predictors primed to use different principles for anticipating metagame behaviour of a roster).
>
> Package all this work and its processes into a dedicated module for Game Balance Optimisation that I can ask you to run any time and all these intentions will be invoked again without me needing to repeat myself. I don't want the Game Balance Optimisation process to just be a mere shell script to launch a fixed simulation process but an orchestrated agentic optimisation process that includes use of the simulation infrastructure as one part of it.

The quota and the 4.5 hours in it were that night's. The rest is standing.

## What a good roster is (9 December 2026)

Every team has a substantial win rate in most draws (deal and night events) when only the day discussion is played
again. Reduce the share of draws that heavily favour one team. That is what "balanced (high dynamism)" means here: the
teams are even, and the talk decides.

The talk should reward skill too (24 December 2026, his words):

> I want to develop a paradigm for detecting the impact of skill on game outcomes. I think we should systematically measure
> how much the allocation of model intelligence level across teams influences the likelihood of a team-winning. Future
> simulations should include haiku, sonnet and Opus models and we should optimise towards rosters that are both
> statistically dynamic per scenario within a roster but also sensitive in outcome per scenario to which teams have more
> intelligent players. There should be some amount of deliberate simulation of scenarios with highly skewed intelligence
> allocation across teams (As assigned at the end of the night time, not the beginning).

How that is measured: [SKILL.md](SKILL.md).

### What a good roster is now (30 December 2026, his words; where it differs from the above, this wins)

> Balance doesn't necessarily mean 33% per team. It could be more appropriate to target win rates proportional to player count with respect to team such that, with 1 pyre player out of 5 total we get around 20% pyre team wins. I guess my inclination at this point is that a good balance will be somewhere between that distribution and even win rates per team. We don't want to optimise too strongly for precise win rate distributions though so using a relaxed range like that is probably healthy. Good rosters will be defined more by how often they generate interesting games, where skill plays a large role and interesting deceptions occur and either succeed or nearly do because clever deductions or gambits by Centaur players save the day at the last minute. Your natural inclinations will lead you towards optimising towards shallow criteria for quality but I actually really care about holistic quality here and I want you to invoke personas and theoretical work and whatever metacognitive approaches you can think of to get yourself to be better at designing towards interestingness of rosters. Treat my above heuristics for interesting games as a starting point for brainstorming more. Also look for useful quantitative measures of quality but don't anchor too hard on them. Finding good games should involve some qualitative evaluation of individual game interestingness and aggregate propensity for interestingness as well.
> Put serious thought into ensuring the scaffold for game simulations realistically mirrors the nature of real werewolf games with humans and also give care to the implementation of the AI players to be diverse, interesting players and not wasteful of tokens. You should design a mechanism by which metagame learning can accrue somewhat, such as by challenging multiple player agent designers to optimise their agent prompts with reference to past games, maybe with different visibility across games so different agent authors explore divergent paths and keep diversity of the pool of players.

## Standing decisions

- Everything runs in cloud threads, never on Chris's computer.
- No cap on how much AI players may talk. Make them cheap by compact state and modest reasoning.
- Every game counts for both goals, rosters and players: one queue, one ledger, no separate pipelines.
- Keep the family of AI players diverse. Seats are Opus, Sonnet and Haiku, the current versions (24 December;
  before: no Haiku).
- When he gives a quota to burn, the preferred ending is running out of quota, not stopping early. Ramp up fast.
- No new game after the weekly reset (Thursday 1 AM Sydney) unless he says so. After it, only results and write-up.
- A run every Wednesday evening, Sydney time (29 December): "I want werewolf Balance optimisation work to be scheduled every
  Wednesday evening (not Thursday morning) and use whatever weekly quota I have left." How: README, "The weekly run".
- Routine, low-consequence calls are yours, including merging tested work into develop. Ask him only about
  high-consequence ones: changing what players get by default (the recommended presets), or removing a card.
- A room setting must not reach into individual roles and change them in ways a player can't predict. If a role should
  behave differently, change the role or make another one. Every option has a complexity cost to earn back. (23 December)
- Keep distinct mechanics as distinct roles: a new mechanic gets its own card, it doesn't overwrite a good old one. (23 December)
- Talk must run as at a real table: one live flow, no messages held and released together, nothing that proves a message was
  settled before hearing the others (24 December). Never mix results from before this (epoch gym-2 and older) with newer ones.
- Kindlers are the Centaurs' second priority when they face no Werewolf. Never write that they become or count as Werewolves.

- Stop when the week's quota is used up, and never eat significantly into the next week's (30 December, relayed).
- The run never finishes by itself (30 December): "It should be a continuous process that includes reasoning about roster design and
  the meta level process of this process itself including thinking about what measures would be useful to track to optimise towards a better
  game etc. it should not have a finite stopping point but should always run until quota exhaustion." The week's quota is meant: nothing is played after
  the reset.

Add a decision here, dated, when Chris makes one that outlives the run.
