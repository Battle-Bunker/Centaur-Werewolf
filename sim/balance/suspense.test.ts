import { describe, expect, it } from "vitest";
import { fronts, spread } from "./suspense";

describe("how far the talk moves a table", () => {
  it("names the front suspect once half the table has leaned, and counts changes of mind", () => {
    const f = fronts([{ seat: 0, pick: 4 }, { seat: 1, pick: 4 }, { seat: 2, pick: 5 }, { seat: 0, pick: 5 }, { seat: 3, pick: 5 }], 6);
    expect(f.fronts).toEqual([4, 5, 5]); expect(f.moves).toBe(1);
  });
  it("leaves out ties", () => { expect(fronts([{ seat: 0, pick: 1 }, { seat: 1, pick: 2 }, { seat: 2, pick: 3 }], 6).fronts).toEqual([]); });
  it("sees a spread only where groups differ", () => { expect(spread([[0, 1, 0, 1], [1, 0, 1, 0]])).toBe(0); expect(spread([[0, 0, 0, 1], [1, 1, 1, 0]])).toBeGreaterThan(1); });
});
