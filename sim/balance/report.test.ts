import { describe, expect, it } from "vitest";
import { fairRange, flips, oneCardPairs, pBalanced, scoreRosters, type Game } from "./report";

const game = (roster: string, draw: string, winningTeam: string | null, pyreWon = false): Game => ({ label: `${roster}-${draw}-${Math.random()}`, campaign: "t", roster, draw, epoch: "t", valid: true, winningTeam, pyreWon, at: "", session: "t", deck: ["werewolf", "phoenix", "sage", "centaur"], seats: [] });

describe("balance report", () => {
  it("calls even shares balanced and lopsided ones not", () => {
    const even: [number, number][] = [[0.17, 0.53], [0.17, 0.53], [0.17, 0.53]];
    expect(pBalanced([20, 20, 20], 60, even)).toBeGreaterThan(0.95);
    expect(pBalanced([2, 6, 52], 60, even)).toBeLessThan(0.01);
    expect(pBalanced([3, 3, 2], 8, even)).toBeLessThan(0.9);
  });
  it("lets a team win between its share of the players and an even share, with some slack", () => {
    const [c, w, p] = fairRange(["sage", "rustler", "centaur", "centaur", "echo", "werewolf", "werewolf", "phoenix", "lure"]);
    expect(c[0]).toBeCloseTo(1 / 3 - 0.08); expect(c[1]).toBeCloseTo(5 / 9 + 0.08);
    expect(w).toEqual(p); expect(p[0]).toBeCloseTo(2 / 9 - 0.08); expect(p[1]).toBeCloseTo(1 / 3 + 0.08);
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
