import { describe, expect, it } from "vitest";
import { calibrate, density, gp, intervalScore, logScore, observe, similarity, votedSeat } from "./predict-math.ts";

const game = (draw: string, winner: string, pyre = false, votes: [string, number][] = []) => ({ draw, campaign: "c", winningTeam: winner, pyreWon: pyre, seats: votes.map(([team, to], seat) => ({ seat, team, votedFor: `X (seat ${to})` })) });

describe("observed profiles", () => {
  it("counts win shares, the flip rate inside draws, and votes that find the wolf", () => {
    const votes: [string, number][] = [["Centaur team", 2], ["Centaur team", 1], ["Werewolf team", 1]];
    const o = observe([game("a", "centaur", false, votes), game("a", "werewolf", false, votes), game("a", "centaur", false, votes), game("b", "nobody", true, votes), game("b", "nobody", true, votes), game("b", "nobody", true, votes)]);
    expect(o.at.centaur!.x).toBeCloseTo(2 / 6);
    expect(o.at.pyre!.x).toBeCloseTo(0.5);
    expect(o.at.flip!.x).toBeCloseTo((2 / 3) / 2);
    expect(o.at.accuracy!.x).toBeCloseTo(0.5);
    expect(o.at.pile!.x).toBeCloseTo(2 / 3);
  });
  it("trusts games of one draw less than games of many", () => {
    const one = observe(Array.from({ length: 12 }, (_, i) => game("a", i % 2 ? "centaur" : "werewolf")));
    const many = observe(Array.from({ length: 12 }, (_, i) => game(`d${i}`, i % 2 ? "centaur" : "werewolf")));
    expect(one.at.centaur!.se).toBeGreaterThan(many.at.centaur!.se);
    expect(many.at.flip).toBeUndefined();
  });
  it("does not call a change of the strong team a flip", () => {
    const arms = ["a", "b", "c", "d", "e"].flatMap(d => [{ ...game(d, "centaur"), arm: { team: "centaur" } }, { ...game(d, "werewolf"), arm: { team: "werewolf" } }]);
    expect(observe(arms).at.flip).toBeUndefined();
    expect(observe(arms.map(({ arm: _, ...g }) => g)).at.flip!.x).toBe(1);
  });
  it("reads the seat out of a vote", () => { expect(votedSeat("Heron (seat 11)")).toBe(11); expect(votedSeat(null)).toBeNull(); });
});

describe("scores", () => {
  it("puts the stated share of belief inside the interval", () => {
    const d = density({ p: 0.4, low: 0.3, high: 0.5 });
    expect(d.reduce((a, x, i) => { const t = (i + 0.5) / d.length; return a + (t >= 0.3 && t <= 0.5 ? x : 0); }, 0)).toBeCloseTo(0.8, 1);
  });
  it("rewards being close, and being sure only when right", () => {
    const s = (p: number, w: number, x: number) => logScore(density({ p, low: p - w, high: p + w }), { x, se: 0.05 });
    expect(s(0.4, 0.1, 0.4)).toBeGreaterThan(s(0.6, 0.1, 0.4));
    expect(s(0.4, 0.05, 0.4)).toBeGreaterThan(s(0.4, 0.2, 0.4));
    expect(s(0.7, 0.05, 0.4)).toBeLessThan(s(0.7, 0.2, 0.4));
  });
  it("knows whether the result fell inside the range", () => expect(intervalScore({ p: 0.4, low: 0.3, high: 0.5 }, { x: 0.55, se: 0.1 })).toBe(false));
});

describe("learning from past decks", () => {
  it("similar decks pull the estimate, unrelated ones do not", () => {
    expect(similarity(["a", "a", "b"], ["a", "b", "b"])).toBeCloseTo((2 / 3) ** 2);
    const near = gp([{ k: 0.9, y: 0.2, se: 0.05 }], [[1]], 0.14), far = gp([{ k: 0, y: 0.2, se: 0.05 }], [[1]], 0.14);
    expect(near.mean).toBeGreaterThan(0.1); expect(near.sd).toBeLessThan(far.sd); expect(far.mean).toBeCloseTo(0);
  });
  it("corrects a steady lean and leaves an unknown author alone", () => {
    const c = calibrate([0.2, 0.25, 0.3, 0.35, 0.3, 0.2].map(said => ({ said, was: said + 0.2, se: 0.03 })));
    expect(c.at(0.27)).toBeGreaterThan(0.42);
    expect(calibrate([]).at(0.27)).toBeCloseTo(0.27);
  });
});
