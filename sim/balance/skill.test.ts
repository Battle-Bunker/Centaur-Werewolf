import { describe, expect, it } from "vitest";
import { ROLE } from "../../shared/roles";
import { dealFixed } from "../../shared/engine";
import { armTeams, isSkewed, nextArm, pairOf, teamsOfState, tiersFor } from "../gym/dawn";
import { flips, type Game } from "./report";
import { finding, fitSkill, follows, imposters, mirrorsOf, skewed, swing, type SkillGame, type Tier } from "./skill";

let n = 0;
/** A five-seat game: three Centaurs, two on the Werewolf team, with a tier for each side. */
const game = (roster: string, winner: "centaur" | "werewolf", tiers: { centaur: Tier; werewolf: Tier }, arm = false, draw = `${roster}/d${++n}`): SkillGame => ({
  label: `g${++n}`, campaign: "t", roster, draw, fingerprint: draw, epoch: "t", valid: true, winningTeam: winner, pyreWon: false, deck: ["sage", "moonsage", "werewolf", "centaur", "herder"],
  ...(arm ? { arm: { team: tiers.centaur === "opus" ? "centaur" : "werewolf", strong: "opus", weak: "haiku" } } : {}),
  seats: (["Sage", "Foal", "Herder", "Werewolf", "Moonsage"] as const).map((dealt, seat) => { const t = seat < 3 ? "centaur" : "werewolf"; return { seat, player: "x", model: tiers[t], dealt, held: dealt, team: t === "centaur" ? "Centaur team" : "Werewolf team", dawn: t, won: t === winner, votedFor: seat < 3 && tiers.centaur === "opus" ? "A (seat 3)" : "B (seat 0)" }; }),
});
const strongC = { centaur: "opus", werewolf: "haiku" } as const, strongW = { centaur: "haiku", werewolf: "opus" } as const;
/** `won` of `of` games won by the side with the strong tier, each side favoured in half of them. */
const set = (roster: string, won: number, of: number) => Array.from({ length: of }, (_, i) => { const c = i % 2 === 0, smart = Math.floor(i / 2) < won / 2; return game(roster, c === smart ? "centaur" : "werewolf", c ? strongC : strongW, true); });

describe("dealing tiers at dawn", () => {
  it("skews every nth draw and takes the pairs in turn", () => {
    const skew = { every: 3, pairs: [["opus", "haiku"], ["opus", "sonnet"]] as [Tier, Tier][] };
    expect([1, 2, 3, 6].map(d => isSkewed(skew, d))).toEqual([false, false, true, true]);
    expect([3, 6, 9].map(d => pairOf(skew, d)[1])).toEqual(["haiku", "sonnet", "haiku"]);
    expect(isSkewed(undefined, 3)).toBe(false);
  });
  it("favours each team present once before any twice, also when workers ask at the same moment", () => {
    const teams = armTeams(["pyre", "centaur", "loner", "werewolf", "centaur"]);
    expect(teams).toEqual(["centaur", "werewolf", "pyre"]);
    expect([1, 2, 3].map(r => nextArm(teams, [], r))).toEqual(teams);
    expect(nextArm(teams, ["centaur", "pyre"], 4)).toBe("werewolf");
    expect(armTeams(["centaur", "centaur"])).toEqual([]);
    expect(tiersFor(["centaur", "loner", "pyre"], { team: "pyre", strong: "opus", weak: "haiku" })).toEqual(["haiku", "haiku", "opus"]);
  });
  it("reads teams from the cards as they lie at dawn, not as they were dealt", () => {
    const s = dealFixed(["sage", "werewolf", "centaur", "phoenix", "kindler", "herder"], 3);
    expect(teamsOfState(s)).toEqual(["centaur", "werewolf", "centaur"]);
    [s.cards[0], s.cards[1]] = [s.cards[1], s.cards[0]]; [s.inst[0], s.inst[1]] = [s.inst[1], s.inst[0]];
    expect(teamsOfState(s)).toEqual(["werewolf", "centaur", "centaur"]);
  });
});

describe("skill", () => {
  it("finds no sway where the strong side wins half, and much where it wins nearly always", () => {
    const f = fitSkill([...set("coin", 20, 40), ...set("chess", 36, 40)]), by = Object.fromEntries(f.rosters.map(r => [r.roster, r]));
    expect(by.chess.sway.x).toBeGreaterThan(0.6);
    expect(by.coin.sway.x).toBeLessThan(by.chess.sway.x - 0.2);
    expect(by.chess.sway.lo).toBeLessThan(by.chess.sway.x);
    const flat = fitSkill(set("coin", 20, 40));
    expect(Math.abs(flat.sway.x)).toBeLessThan(0.02);
    expect(flat.sway.hi).toBeGreaterThan(0.1);
  });
  it("counts skewed games without a model", () => {
    const s = skewed([...set("a", 16, 20), game("a", "centaur", strongC)]);
    expect(s.games).toBe(20);
    expect(s.teams.centaur).toEqual({ strong: [8, 10], weak: [2, 10] });
    expect(s.sway).toBeCloseTo(0.6);
  });
  it("tells a change of the strong team from a plain replay", () => {
    const gs = [game("a", "centaur", strongC, true, "a/d1"), game("a", "werewolf", strongW, true, "a/d1"), game("a", "centaur", strongC, false, "a/d2"), game("a", "centaur", strongW, false, "a/d2")];
    expect(swing(gs)).toEqual({ changed: { pairs: 1, flipped: 1 }, same: { pairs: 1, flipped: 0 } });
    expect(flips(gs as unknown as Game[])).toEqual({ pairs: 1, flipped: 0 });
  });
  it("scores Centaur votes by tier against a random vote", () => {
    const f = finding([game("a", "centaur", strongC), game("a", "werewolf", strongW)]);
    expect(f.opus).toEqual({ votes: 3, hit: 1, chance: 0.5 });
    expect(f.haiku!.hit).toBe(0);
  });
  it("knows which imposters mirror a Centaur card of the deck", () => {
    expect(mirrorsOf(ROLE.moonsage)).toContain("sage");
    expect(mirrorsOf(ROLE.palefoal)).toEqual([]);
    expect(mirrorsOf(ROLE.duncentaur)).toContain("centaur");
    expect(mirrorsOf(ROLE.werewolf)).toEqual([]);
    expect(imposters(game("a", "centaur", strongC))).toBe("mirror");
    expect(imposters({ ...game("a", "centaur", strongC), deck: ["moonsage", "werewolf"] })).toBe("other");
    const pale = game("a", "centaur", strongC); pale.seats[4].dealt = "Pale Foal";
    expect(imposters(pale)).toBe("disguise");
  });
});

describe("the favoured team's wins", () => {
  it("counts them, and the nights on which every team took its turn", () => {
    const open = [game("A", "centaur", strongC, true, "A/d1"), game("A", "werewolf", strongW, true, "A/d1")], shut = [game("A", "werewolf", strongC, true, "A/d2"), game("A", "werewolf", strongW, true, "A/d2")];
    expect(follows([...open, ...shut, game("A", "centaur", strongC, true, "A/d3"), game("A", "centaur", strongC)])).toEqual({ won: 4, games: 5, even: 0.5, nights: { "2 of 2": 1, "1 of 2": 1 } });
  });
});
