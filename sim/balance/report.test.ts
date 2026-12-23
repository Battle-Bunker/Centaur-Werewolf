import { describe, expect, it } from "vitest";
import { flips, oneCardPairs, pBalanced, scoreRosters, type Game } from "./report";

const game = (roster: string, draw: string, winningTeam: string | null, pyreWon = false): Game => ({ label: `${roster}-${draw}-${Math.random()}`, campaign: "t", roster, draw, epoch: "t", valid: true, winningTeam, pyreWon, at: "", session: "t", deck: ["werewolf", "phoenix", "sage", "centaur"], seats: [] });

describe("balance report", () => {
  it("calls even shares balanced and lopsided ones not", () => {
    expect(pBalanced([20, 20, 20], 60)).toBeGreaterThan(0.95);
    expect(pBalanced([2, 6, 52], 60)).toBeLessThan(0.01);
    expect(pBalanced([3, 3, 2], 8)).toBeLessThan(0.9);
  });
  it("counts a flip only between replays of one draw", () => {
    expect(flips([game("A", "A/d1", "centaur"), game("A", "A/d1", "nobody", true), game("A", "A/d2", "werewolf"), game("A", "A/d2", "werewolf")])).toEqual({ pairs: 2, flipped: 1 });
  });
  it("counts a shared win for both teams", () => {
    expect(scoreRosters([game("A", "A/d1", "centaur", true)])[0].wins).toEqual({ centaur: 1, werewolf: 0, pyre: 1 });
  });
  it("finds decks one card apart, copies counted", () => {
    const r = (id: string, deck: string[]) => ({ ...scoreRosters([game(id, "x", null)])[0], id, deck });
    expect(oneCardPairs([r("A", ["sage", "sage", "foal"]), r("B", ["sage", "foal", "foal"]), r("C", ["lure", "lure", "foal"])]).map(p => [p.a.id, p.b.id, p.from, p.to])).toEqual([["A", "B", "sage", "foal"]]);
  });
});
