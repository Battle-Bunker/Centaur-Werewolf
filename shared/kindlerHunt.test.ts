/** The Kindler hunt (rule kindlerHunt): what the Centaurs, and the Pyre, need when nobody is on the Werewolf team. */
import { describe, expect, it } from "vitest";
import { countLine, resolveVote } from "./engine";
import type { RoleId } from "./roles";
import { DEFAULT_RULES } from "./settings";

// Seats 0-2 are the Pyre, 3-6 Centaurs: the Pyre Seven table of 23 Dec with both Werewolves in the centre.
const TABLE: RoleId[] = ["phoenix", "lure", "embercarrier", "sage", "rustler", "sentry", "centaur"];
const PYRE = [0, 1, 2], CENTAURS = [3, 4, 5, 6];

describe("the Kindler hunt", () => {
  it("is on by default", () => expect(DEFAULT_RULES.kindlerHunt).toBe(true));

  it("a Kindler falls and the Phoenix does not: the Centaurs win, alone", () => {
    const o = resolveVote(TABLE, [3, 0, 0, 1, 1, 1, 3]);
    expect(o).toMatchObject({ deaths: [1], winningTeam: "centaur", winners: CENTAURS, burned: false, pyreWon: false, hunt: { held: 2, down: 1 }, wolvesDown: 0 });
    expect(o.headline).toBe("Nobody was on the Werewolf team, so the Centaurs hunted Kindlers. A Kindler fell (the Lure) and no Phoenix burned. The Centaurs win.");
    expect(o.counted![1]).toMatchObject({ as: "kindler", team: "pyre" });
    expect(countLine(o)).toBe("1 Kindler to 0 Centaur-team cards");
  });
  it("the Phoenix burns, alone or tied with a Kindler: only the Pyre wins, whatever burningDeniesWolves says", () => {
    for (const burningDeniesWolves of [true, false]) {
      expect(resolveVote(TABLE, [3, 0, 0, 4, 5, 6, 1], { rules: { burningDeniesWolves } })).toMatchObject({ deaths: [0], winningTeam: "nobody", winners: PYRE, pyreWon: true });
      expect(resolveVote(TABLE, [3, 0, 0, 1, 1, 4, 5], { rules: { burningDeniesWolves } })).toMatchObject({ deaths: [0, 1], winningTeam: "nobody", winners: PYRE, burned: true });
    }
  });
  it("a Centaur falls instead: no team wins (the 23 Dec game)", () => {
    expect(resolveVote(TABLE, [4, 0, 0, 5, 3, 3, 3])).toMatchObject({ deaths: [3], winningTeam: "nobody", winners: [], pyreWon: false });
  });
  it("nobody falls: no team wins", () => {
    expect(resolveVote(TABLE, [1, 2, 3, 4, 5, 6, 0])).toMatchObject({ deaths: [], winningTeam: "nobody", winners: [] });
  });
  it("the Blood Price applies: a Kindler tied with a Centaur is no win; without it, it is", () => {
    const votes = [3, 3, 0, 1, 1, 4, 5];
    expect(resolveVote(TABLE, votes)).toMatchObject({ deaths: [1, 3], winningTeam: "nobody", winners: [] });
    expect(resolveVote(TABLE, votes, { rules: { bloodPrice: false } })).toMatchObject({ winningTeam: "centaur", winners: CENTAURS });
  });
  it("with anyone on the Werewolf team there is no hunt: a Kindler's fall is a Werewolf-team win", () => {
    for (const wolf of ["werewolf", "moonsage"] as RoleId[]) {
      const o = resolveVote([...TABLE.slice(0, 6), wolf], [3, 0, 0, 1, 1, 1, 3]);
      expect(o).toMatchObject({ deaths: [1], winningTeam: "werewolf", winners: [6] });
      expect(o.hunt).toBeUndefined();
    }
    expect(resolveVote(TABLE, [3, 0, 0, 1, 1, 1, 3], { bitten: { seat: 6, by: 1 } }).hunt).toBeUndefined();
  });
  it("a lone Phoenix: the Centaurs win unless it burns, even if one of them falls", () => {
    const cards: RoleId[] = ["phoenix", "sage", "centaur", "sentry"];
    const o = resolveVote(cards, [1, 2, 1, 1]);
    expect(o).toMatchObject({ deaths: [1], winningTeam: "centaur", winners: [1, 2, 3], hunt: { held: 0, down: 0 } });
    expect(countLine(o)).toBe("1 player eliminated");
    expect(resolveVote(cards, [1, 0, 3, 0])).toMatchObject({ deaths: [0], winningTeam: "nobody", winners: [0] });
  });
  it("no Phoenix held: the Centaurs win if a Kindler falls, the Pyre if none does", () => {
    const cards: RoleId[] = ["lure", "embercarrier", "sage", "centaur", "sentry"];
    expect(resolveVote(cards, [2, 2, 0, 0, 0])).toMatchObject({ deaths: [0], winningTeam: "centaur", winners: [2, 3, 4], burned: false, pyreWon: false });
    expect(resolveVote(cards, [2, 2, 0, 1, 2])).toMatchObject({ deaths: [2], winningTeam: "nobody", winners: [0, 1], burned: false, pyreWon: true });
    expect(resolveVote(cards, [2, 2, 0, 1, 2], { rules: { pyreFallback: "none" } })).toMatchObject({ winners: [], pyreWon: false });
  });
  it("an Heir's card that turned Phoenix is the Phoenix, not a Kindler", () => {
    expect(resolveVote(["heir", "lure", "sage", "centaur"], [2, 0, 0, 0], { phoenix: [true, false, false, false] })).toMatchObject({ winners: [0, 1], burned: true, hunt: { held: 1, down: 0 } });
  });
  it("no Pyre at the table, or the rule off: the Centaurs win only if nobody falls", () => {
    expect(resolveVote(["sage", "centaur", "sentry"], [1, 2, 0])).toMatchObject({ winningTeam: "centaur" });
    expect(resolveVote(["sage", "centaur", "sentry"], [1, 0, 0])).toMatchObject({ winningTeam: "nobody" });
    expect(resolveVote(TABLE, [3, 0, 0, 1, 1, 1, 3], { rules: { kindlerHunt: false } })).toMatchObject({ deaths: [1], winningTeam: "nobody", winners: [] });
  });
  it("never lets the Centaurs and the Pyre win together, over every kind of vote", () => {
    let seed = 7; const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const seen = new Set<string>();
    for (let g = 0; g < 5000; g++) {
      const votes = TABLE.map((_, i) => { const v = rnd(6); return v >= i ? v + 1 : v; });
      const o = resolveVote(TABLE, votes);
      expect(o.winners.some(i => i < 3) && o.winners.some(i => i > 2)).toBe(false);
      expect(o.pyreWon).toBe(o.deaths.includes(0));
      seen.add(o.pyreWon ? "pyre" : o.winningTeam);
    }
    expect([...seen].sort()).toEqual(["centaur", "nobody", "pyre"]);
  });
});
