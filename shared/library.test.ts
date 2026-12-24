/** The primary card library (docs/design/library.md): a lean set that can build a game on its own, with its pairings. */
import { describe, expect, it } from "vitest";
import { CENTER_MAX, CENTER_MIN, PRIMARY_ROLES, recommendedDeck, RESEARCH_DECKS, ROLE, ROLES } from "./roles";

const primary = new Set(PRIMARY_ROLES.map(r => r.id));

describe("card library", () => {
  it("every role is in exactly one library", () => {
    for (const r of ROLES) expect(["primary", "extended"], r.id).toContain(r.library);
  });
  it("the primary set is lean: 14 to 24 roles (18 from the research, plus the Hush, Pale Foal, Cutpurse, Ostler, Wrangler and Assayer the owner approved)", () => {
    expect(PRIMARY_ROLES.length).toBeGreaterThanOrEqual(14);
    expect(PRIMARY_ROLES.length).toBeLessThanOrEqual(24);
    for (const id of ["hush", "palefoal", "cutpurse", "ostler", "wrangler", "assayer"]) expect(primary.has(id), id).toBe(true);
  });
  it("gives each team a basic kit", () => {
    for (const id of ["werewolf", "centaur", "sage", "phoenix", "kindler"]) expect(primary.has(id), id).toBe(true);
    for (const team of ["werewolf", "centaur", "pyre"]) expect(PRIMARY_ROLES.filter(r => r.team === team).length, team).toBeGreaterThanOrEqual(3);
  });
  it("never offers a twin without its original", () => {
    for (const r of PRIMARY_ROLES) if (r.twinOf) expect(primary.has(r.twinOf), `${r.id} needs ${r.twinOf}`).toBe(true);
  });
  it("never offers a card that passes for another without that other", () => {
    for (const r of PRIMARY_ROLES) if (r.looksAs) expect(primary.has(r.looksAs), `${r.id} needs ${r.looksAs}`).toBe(true);
  });
  it("offers a Herder only with a Stray Herder (research change 3)", () => {
    if (primary.has("herder")) expect(primary.has("strayherder")).toBe(true);
  });
  it("can deal 5 to 8 players with 3 centre cards from the primary set alone, as the research's leading decks do", () => {
    const decks = [
      ["werewolf", "palefoal", "phoenix", "lure", "sage", "rustler", "centaur", "centaur"], // Two-Foal Pale Pyre, 5
      ["werewolf", "werewolf", "phoenix", "lure", "sage", "moonsage", "rustler", "centaur", "pickpocket"], // PY6, 6
      ["werewolf", "werewolf", "phoenix", "lure", "sage", "moonsage", "rustler", "centaur", "assayer"], // Assayer Six, 6
      ["werewolf", "werewolf", "phoenix", "lure", "embercarrier", "sage", "rustler", "sentry", "centaur", "pickpocket"], // P7 ember, 7
      ["werewolf", "werewolf", "phoenix", "lure", "embercarrier", "sage", "hollowsage", "echo", "sentry", "centaur", "rustler"], // Pyre Eight (Hollow Sage), 8
    ];
    for (const d of decks) for (const id of d) expect(ROLE[id]?.library, id).toBe("primary");
  });
  it("recommends the research's leading decks at 5 to 8 players, and primary-only decks at every size", () => {
    for (const n of [5, 6, 7, 8]) expect(recommendedDeck(n, 3), `${n}p`).toEqual(RESEARCH_DECKS[n]);
    for (let n = 3; n <= 12; n++) for (let c = CENTER_MIN; c <= CENTER_MAX; c++) {
      const d = recommendedDeck(n, c);
      expect(d.filter(id => ROLE[id].library !== "primary"), `${n}p ${c}c`).toEqual([]);
      expect(d.includes("herder"), `${n}p ${c}c Herder pairing`).toBe(d.includes("strayherder"));
    }
  });
});
