import { describe, expect, it } from "vitest";
import { timeWarning, type WarnInput } from "./timeWarning";

const base: WarnInput = { phase: "vote", ends: 100_000, now: 0, planReady: false, nightOpen: false, voted: false, dayReady: false };
const at = (o: Partial<WarnInput>) => timeWarning({ ...base, ...o });

describe("the last seconds of a timed phase", () => {
  it("is silent until the warning window, and after the time is up", () => {
    expect(at({ now: 100_000 - 11_000 })).toBeNull();
    expect(at({ now: 100_000 })).toBeNull();
    expect(at({ phase: "night", now: 100_000 - 16_000 })).toBeNull();
    expect(at({ phase: "lobby", now: 99_000 })).toBeNull();
    expect(at({ phase: "ended", now: 99_000 })).toBeNull();
    expect(at({ phase: "day", ends: null, now: 99_000 })).toBeNull();
  });

  it("warns a player who has not voted that the vote will be random", () => {
    expect(at({ now: 100_000 - 9_500 })).toEqual({ secs: 10, urgent: false, text: expect.stringContaining("at random") });
    expect(at({ now: 100_000 - 3_000 })?.urgent).toBe(true);
    expect(at({ now: 100_000 - 3_000, voted: true })?.text).not.toContain("random");
  });

  it("warns the night's planner about steps without a rule, and not once they are ready", () => {
    expect(at({ phase: "night", now: 100_000 - 14_000, nightOpen: true })?.text).toContain("at random");
    expect(at({ phase: "night", now: 100_000 - 14_000, nightOpen: false })?.text).not.toContain("random");
    expect(at({ phase: "night", now: 100_000 - 14_000, nightOpen: true, planReady: true })).toBeNull();
  });

  it("warns the discussion that the vote is coming", () => {
    expect(at({ phase: "day", now: 100_000 - 15_000 })).toEqual({ secs: 15, urgent: false, text: expect.stringContaining("vote opens") });
  });
});
