import { describe, expect, it } from "vitest";
import { timeWarning, type WarnInput } from "./timeWarning";

const base: WarnInput = { phase: "night", ends: 100_000, now: 0, planReady: false, nightOpen: false };
const at = (o: Partial<WarnInput>) => timeWarning({ ...base, ...o });

describe("the last seconds of the night's planning", () => {
  it("is silent until the warning window, after the time is up, and in every other phase", () => {
    expect(at({ now: 100_000 - 16_000 })).toBeNull();
    expect(at({ now: 100_000 })).toBeNull();
    expect(at({ ends: null, now: 99_000 })).toBeNull();
    for (const phase of ["lobby", "day", "vote", "ended"]) expect(at({ phase, now: 99_000 })).toBeNull();
  });

  it("warns the planner about steps without a rule, and not once they are ready", () => {
    expect(at({ now: 100_000 - 14_000, nightOpen: true })).toEqual({ secs: 14, urgent: false, text: expect.stringContaining("at random") });
    expect(at({ now: 100_000 - 14_000, nightOpen: false })?.text).not.toContain("random");
    expect(at({ now: 100_000 - 3_000, nightOpen: true })?.urgent).toBe(true);
    expect(at({ now: 100_000 - 14_000, nightOpen: true, planReady: true })).toBeNull();
  });
});
