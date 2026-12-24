/** Required cards (the room setting mustDeal): at least one of a team's marked roles is dealt to a player. */
import { describe, expect, it } from "vitest";
import { COMMAND, availability, HOME_CONTEXT, type CommandContext } from "./commands";
import { deckProblem, seededRng, shuffle, shuffleDeck } from "./engine";
import { describeRequired, requiredCards, withRequired } from "./mustDeal";
import { ROLE } from "./roles";
import { loadConfig } from "./presetLoad";
import { defaultSettings, snapshotConfig } from "./presets";

const DECK = ["werewolf", "werewolf", "sage", "centaur", "rustler", "phoenix", "lure", "chiron"];
const lobby: CommandContext = { ...HOME_CONTEXT, phase: "lobby", member: true, host: true, players: 5, center: 3, deck: DECK };

describe("the deal", () => {
  it("without requirements is exactly the plain shuffle", () => {
    for (const must of [undefined, null, {}, { werewolf: [] }, { pyre: ["kindler"] }]) expect(shuffleDeck(DECK, 5, seededRng(9), must)).toEqual(shuffle(DECK, seededRng(9)));
  });
  it("always gives a player one of the marked roles, for every team that has a set, and no more than that", () => {
    const rng = seededRng(1);
    let phoenixInCentre = 0, plainNoWolf = 0;
    for (let i = 0; i < 4000; i++) {
      const cards = shuffleDeck(DECK, 5, rng, { werewolf: ["werewolf"], pyre: ["phoenix", "lure"] }), dealt = cards.slice(0, 5);
      expect([...cards].sort()).toEqual([...DECK].sort());
      expect(dealt).toContain("werewolf");
      expect(dealt.includes("phoenix") || dealt.includes("lure")).toBe(true);
      if (!dealt.includes("phoenix")) phoenixInCentre++;
      if (!shuffleDeck(DECK, 5, rng).slice(0, 5).includes("werewolf")) plainNoWolf++;
    }
    expect(phoenixInCentre).toBeGreaterThan(500);
    expect(plainNoWolf).toBeGreaterThan(200); // without the setting it does happen (3/28)
  });
  it("leaves every deal that qualifies equally likely", () => {
    // Four distinct cards, two seats, the Werewolf required: 2 places for it, 6 orders of the rest.
    const N = 24000, seen = new Map<string, number>(), rng = seededRng(5);
    for (let i = 0; i < N; i++) { const k = shuffleDeck(["werewolf", "sage", "rustler", "phoenix"], 2, rng, { werewolf: ["werewolf"] }).join(); seen.set(k, (seen.get(k) ?? 0) + 1); }
    expect(seen.size).toBe(12);
    for (const n of seen.values()) expect(Math.abs(n - N / 12)).toBeLessThan(250);
  });
  it("is refused when there are more required teams than players", () => {
    const deck = ["werewolf", "sage", "phoenix", "oxpecker", "centaur", "rustler"], must = { werewolf: ["werewolf"], centaur: ["sage"], pyre: ["phoenix"], loner: ["oxpecker"] };
    expect(deckProblem(deck, 3, 3, {}, must)).toMatch(/3 players cannot hold a required card from each of 4 teams/);
    expect(deckProblem(deck, 3, 3, {}, { ...must, loner: [] })).toBeNull();
  });
});

describe("one of each in the centre", () => {
  const team = (id: string) => ROLE[id].team;
  it("puts a card of every team there, so the teams at the table always have the same size", () => {
    const rng = seededRng(3);
    for (let i = 0; i < 500; i++) {
      const cards = shuffleDeck(DECK, 5, rng, null, true);
      expect(cards.slice(5).map(team).sort()).toEqual(["centaur", "pyre", "werewolf"]);
      expect([...cards].sort()).toEqual([...DECK].sort());
    }
  });
  it("changes no deal while it is off", () => {
    expect(shuffleDeck(DECK, 5, seededRng(9), null, false)).toEqual(shuffle(DECK, seededRng(9)));
  });
  it("is refused when it cannot be met, instead of dealing forever", () => {
    expect(deckProblem(DECK, 5, 3, { mixedCentre: true })).toBeNull();
    expect(deckProblem([...DECK.slice(0, 7), "oxpecker"], 5, 3, { mixedCentre: true })).toMatch(/4 teams, but the centre holds 3/);
    const one = ["werewolf", "sage", "centaur", "rustler", "phoenix", "lure"];
    expect(deckProblem(one, 3, 3, { mixedCentre: true }, { werewolf: ["werewolf"] })).toMatch(/only one card/);
    expect(deckProblem(one, 3, 3, { mixedCentre: true })).toBeNull();
  });
});

describe("the setting", () => {
  it("ignores roles that are not in the deck, and drops empty sets", () => {
    expect(requiredCards(DECK, { pyre: ["kindler", "phoenix"], werewolf: ["glamour"] })).toEqual([{ team: "pyre", roles: ["phoenix"] }]);
    expect(withRequired({ pyre: ["phoenix"] }, "pyre", [])).toBeUndefined();
    expect(withRequired({ pyre: ["phoenix"] }, "werewolf", ["werewolf", "werewolf"])).toEqual({ pyre: ["phoenix"], werewolf: ["werewolf"] });
    expect(describeRequired(DECK, { pyre: ["phoenix", "lure"] })[0]).toMatch(/^Pyre: at least one card among .* is always dealt to a player/);
  });
  it("takes only roles of the team that are in the deck, from the host, in the lobby", () => {
    const can = (team: string, roles: string[], ctx = lobby) => availability(COMMAND["setup.setMustDeal"], ctx, { team, roles });
    expect(can("werewolf", ["werewolf"])).toEqual({ ok: true });
    expect(can("werewolf", [])).toEqual({ ok: true });
    expect(can("werewolf", ["sage"])).toMatchObject({ ok: false, reason: expect.stringMatching(/not on this team/) });
    expect(can("pyre", ["kindler"])).toMatchObject({ ok: false, reason: expect.stringMatching(/no Kindler in the deck/) });
    expect(can("werewolf", ["werewolf"], { ...lobby, host: false })).toMatchObject({ ok: false });
    expect(can("werewolf", ["werewolf"], { ...lobby, phase: "night" })).toMatchObject({ ok: false });
  });
  it("is part of a preset, checked when it is loaded; a preset without it requires nothing", () => {
    const base = snapshotConfig(defaultSettings(5)), load = (config: Record<string, unknown>) => loadConfig(config, { base, ctx: lobby, accepts: () => false });
    const saved = snapshotConfig({ ...base, deck: DECK, mustDeal: { werewolf: ["werewolf"], pyre: ["phoenix", "kindler"] } });
    expect(load(saved)).toMatchObject({ dropped: [], config: { mustDeal: { werewolf: ["werewolf"], pyre: ["phoenix"] } } });
    const odd = load({ deck: DECK, mustDeal: { martians: ["werewolf"], werewolf: ["sagittarius"], pyre: "all", centaur: ["sage"] } });
    expect(odd.config.mustDeal).toEqual({ centaur: ["sage"] });
    expect(odd.dropped).toHaveLength(3);
    expect("mustDeal" in load({ deck: DECK }).config).toBe(false);
  });
});
