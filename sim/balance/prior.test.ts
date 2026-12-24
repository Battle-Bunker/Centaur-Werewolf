import { describe, expect, it } from "vitest";
import { belief, learnPrior, worth, type Outcome } from "./prior";

/** `rosters` rosters of 40 games on 20 nights; roster r wins a share of `rate(r)` of them, spread evenly over its nights. */
const ledger = (rosters: number, rate: (r: number) => number): Outcome[] => Array.from({ length: rosters }, (_, r) => Array.from({ length: 40 }, (_, i) => ({ roster: `R${r}`, night: `${r}/${i % 20}`, won: (i * 0.618 + r * 0.37) % 1 < rate(r) }))).flat();

describe("the average roster as a prior", () => {
  it("weighs much when rosters are alike, little when they differ", () => {
    const alike = learnPrior(ledger(20, () => 0.4)), apart = learnPrior(ledger(20, r => (r % 2 ? 0.1 : 0.7)));
    expect(alike.weight).toBeGreaterThan(60);
    expect(apart.weight).toBeLessThan(10);
    expect(alike.mean).toBeCloseTo(0.4, 1);
  });
  it("does not take likeness between replays of one night for a trait of the roster", () => {
    const nights = Array.from({ length: 30 }, (_, r) => Array.from({ length: 20 }, (_, i) => ({ roster: `R${r}`, night: `${r}/${i >> 1}`, won: ((i >> 1) * 0.618 + r * 0.37) % 1 < 0.4 }))).flat();
    expect(learnPrior(nights).weight).toBeGreaterThan(60);
  });
  it("starts from what run 2 found when there are no games", () => {
    expect(learnPrior([])).toEqual({ mean: 1 / 3, weight: 60 });
  });
  it("counts replays of one night for less than new nights", () => {
    expect(worth(12, 12)).toBe(12);
    expect(worth(12, 4)).toBeLessThan(9);
    const [a, b] = belief({ mean: 0.25, weight: 40 }, 0, 0, 0);
    expect([a, b]).toEqual([10, 30]);
  });
});
