/** The primary card library (docs/design/library.md): a lean set that can build a game on its own, with its pairings. */
import { describe, expect, it } from "vitest";
import { PRIMARY_ROLES, ROLE, ROLES } from "./roles";

const primary = new Set(PRIMARY_ROLES.map(r => r.id));

describe("card library", () => {
  it("every role is in exactly one library", () => {
    for (const r of ROLES) expect(["primary", "extended"], r.id).toContain(r.library);
  });
  it("the primary set is lean: 14 to 18 roles", () => {
    expect(PRIMARY_ROLES.length).toBeGreaterThanOrEqual(14);
    expect(PRIMARY_ROLES.length).toBeLessThanOrEqual(18);
  });
  it("gives each team a basic kit", () => {
    for (const id of ["werewolf", "centaur", "sage", "phoenix", "kindler"]) expect(primary.has(id), id).toBe(true);
    for (const team of ["werewolf", "centaur", "pyre"]) expect(PRIMARY_ROLES.filter(r => r.team === team).length, team).toBeGreaterThanOrEqual(3);
  });
  it("never offers a twin without its original", () => {
    for (const r of PRIMARY_ROLES) if (r.twinOf) expect(primary.has(r.twinOf), `${r.id} needs ${r.twinOf}`).toBe(true);
  });
  it("offers a Herder only with a Stray Herder (research change 3)", () => {
    if (primary.has("herder")) expect(primary.has("strayherder")).toBe(true);
  });
  it("can deal 5 to 8 players with 3 centre cards from the primary set alone, as the research's leading decks do", () => {
    const decks = [
      ["werewolf", "werewolf", "phoenix", "lure", "sage", "rustler", "sentry", "centaur"], // Little Pyre, 5
      ["werewolf", "werewolf", "phoenix", "lure", "sage", "moonsage", "rustler", "centaur", "pickpocket"], // PY6, 6
      ["werewolf", "werewolf", "moonsage", "strayherder", "sage", "herder", "rustler", "sentry", "centaur", "centaur"], // K7, 7
      ["werewolf", "werewolf", "phoenix", "lure", "embercarrier", "sage", "hollowsage", "echo", "sentry", "centaur", "rustler"], // Pyre Eight (Hollow Sage), 8
    ];
    for (const d of decks) for (const id of d) expect(ROLE[id]?.library, id).toBe("primary");
  });
});
