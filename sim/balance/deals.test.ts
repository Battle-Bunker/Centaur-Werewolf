import { describe, expect, it } from "vitest";
import { fitDeals, forecast, solve, type Deal } from "./deals";

/** 100 games of each deal; `wins` of them go to each team in turn. */
const play = (sizes: Deal["sizes"], wins: [number, number, number]): Deal[] => Array.from({ length: 100 }, (_, i) => ({ sizes, won: [i < wins[0], i < wins[1], i < wins[2]] }));

describe("forecasting a deck from its make-up", () => {
  const model = fitDeals([...play([3, 2, 1], [20, 60, 20]), ...play([4, 1, 1], [50, 20, 30]), ...play([2, 2, 2], [20, 35, 45])]);
  it("learns how often each team wins a deal", () => {
    const m = model([3, 2, 1]);
    expect(m[0]).toBeCloseTo(0.2, 1); expect(m[1]).toBeCloseTo(0.6, 1);
    expect(model([4, 1, 1])[0]).toBeGreaterThan(model([3, 2, 1])[0]);
  });
  it("never lets the Pyre win a deal without Pyre", () => { expect(model([4, 2, 0])[2]).toBe(0); });
  it("averages over the deals a deck can give", () => {
    const sure = forecast(model, [3, 2, 1], 6);
    expect(sure.shares).toEqual(model([3, 2, 1]));
    const flat = forecast(() => [0.7, 0.2, 0.1], [4, 3, 2], 6);
    expect(flat.shares[0]).toBeCloseTo(0.7, 6); expect(flat.lopsided).toBeCloseTo(1, 6);
  });
  it("solves equations", () => { expect(solve([[0, 2], [1, 1]], [4, 3]).map(x => +x.toFixed(6))).toEqual([1, 2]); });
});
