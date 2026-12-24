import { describe, expect, it } from "vitest";
import { sound } from "./epoch";

describe("a game a player left", () => {
  const row = (errors: string[], epoch = "gym-3") => sound({ epoch, valid: true, errors });
  it("does not count once that player missed the vote, though a missed turn to speak is nothing", () => {
    expect(row(["vote@3: queue: no answer before the deadline"])).toMatchObject({ valid: false, why: "a player left before the vote" });
    expect(row(["speak@3: queue: no answer before the deadline"]).valid).toBe(true);
    expect(row([]).valid).toBe(true);
  });
  it("leaves older epochs as they were written up", () => { expect(row(["vote@3: queue: no answer before the deadline"], "gym-2").valid).toBe(true); });
});
