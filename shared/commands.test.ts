import { describe, expect, it } from "vitest";
import { availability, COMMAND, type CommandContext } from "./commands";

/** A seated player at night, with the given open steps and copied role. */
const night = (openSteps: string[], adoptOpen: string[]) => ({ phase: "night", member: true, seated: true, host: false, openSteps, adoptOpen } as unknown as CommandContext);
const ok = (id: "night.planStep" | "night.clearStep", ctx: CommandContext, args?: Record<string, unknown>) => availability(COMMAND[id], ctx, args).ok;

describe("a copier's night rules", () => {
  it("before the copy, only the copy step can be written", () => {
    const ctx = night(["echo"], []);
    expect([ok("night.planStep", ctx), ok("night.planStep", ctx, { step: "echo" }), ok("night.planStep", ctx, { step: "read", as: "sage" })]).toEqual([true, true, false]);
  });
  it("after the copy, the command is open with no arguments (the palette's page) and with \"as\", not for the copy step again", () => {
    const ctx = night([], ["sage"]);
    expect([ok("night.planStep", ctx), ok("night.planStep", ctx, { step: "read", as: "sage" }), ok("night.planStep", ctx, { step: "echo" })]).toEqual([true, true, false]);
    expect([ok("night.clearStep", ctx), ok("night.clearStep", ctx, { step: "read", as: "sage" }), ok("night.clearStep", ctx, { step: "echo" })]).toEqual([true, true, false]);
  });
  it("with nothing left to decide, both are refused", () => {
    const ctx = night([], []);
    expect([ok("night.planStep", ctx), ok("night.clearStep", ctx)]).toEqual([false, false]);
  });
});
