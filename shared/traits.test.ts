import { describe, expect, it } from "vitest";
import { ROLES } from "./roles";
import { countWith, describeProfile, FACETS, matches, profileOf, toggle, type Selection } from "./traits";

const ids = ROLES.map(r => r.id);
const find = (sel: Selection) => ids.filter(id => matches(id, sel));

describe("character traits (the gallery's taxonomy)", () => {
  it("files every role: at least one night deed, and every deed is a known facet value", () => {
    const verbs = new Set(FACETS.find(f => f.id === "night")!.values.map(v => v.id));
    const zones = new Set(FACETS.find(f => f.id === "touches")!.values.map(v => v.id));
    for (const id of ids) {
      const p = profileOf(id);
      expect(p.night.length, id).toBeGreaterThan(0);
      for (const d of p.night) { expect(verbs.has(d.verb), `${id} ${d.verb}`).toBe(true); if (d.zone) expect(zones.has(d.zone)).toBe(true); }
      expect(describeProfile(id)[0].values.length, id).toBeGreaterThan(0);
    }
  });

  it("keeps the dimensions few: four facets, at most seven values each", () => {
    expect(FACETS).toHaveLength(4);
    for (const f of FACETS) expect(f.values.length).toBeLessThanOrEqual(7);
  });

  it("every facet value finds at least one card", () => {
    for (const f of FACETS) for (const v of f.values) expect(find({ [f.id]: [v.id] }).length, `${f.id}:${v.id}`).toBeGreaterThan(0);
  });

  it("matches the night verb and whose card on the SAME deed", () => {
    const ownSwappers = find({ night: ["move"], touches: ["own"] });
    expect(ownSwappers).toEqual(expect.arrayContaining(["rustler", "pickpocket", "cutpurse", "drifter", "latecomer", "poacher", "farrier"]));
    // The Wrangler and the Spooker swap other cards, never their own; the Sentry looks at its own card but swaps nothing.
    for (const id of ["wrangler", "spooker", "sentry", "sage"]) expect(ownSwappers).not.toContain(id);
    const centreLookers = find({ night: ["see"], touches: ["centre"] });
    expect(centreLookers).toEqual(expect.arrayContaining(["centaur", "herder", "herald", "gleaner", "werewolf"]));
    expect(centreLookers).not.toContain("sage");
  });

  it("files the powers people ask for", () => {
    expect(find({ night: ["copy"] }).sort()).toEqual(["echo", "gleaner", "turncoat"]);
    expect(find({ day: ["vote"] })).toContain("bellwether");
    expect(find({ nature: ["fate"] })).toContain("whelp");
    expect(find({ night: ["see"], touches: ["players"] })).toEqual(expect.arrayContaining(["apprentice", "outrider", "strayoutrider"]));
    expect(find({ nature: ["twin"] })).toContain("strayoutrider");
    expect(find({ day: ["vote"] })).toEqual(expect.arrayContaining(["chiron", "heavyhand"]));
    expect(find({ nature: ["wolf"] })).toEqual(expect.arrayContaining(["werewolf", "hollowsage", "duncentaur"]));
    expect(find({ nature: ["wolf"] })).not.toContain("stalkinghorse");
    // Wolf allies: on the Werewolf team, not Werewolves (the Hollow Sage IS one; the Stalking Horse is a decoy).
    expect(find({ nature: ["ally"] })).toEqual(expect.arrayContaining(["moonsage", "strayherder", "strayoutrider", "paleherald", "greyherder", "spooker", "hush"]));
    for (const id of ["hollowsage", "werewolf", "stalkinghorse", "sage"]) expect(find({ nature: ["ally"] })).not.toContain(id);
    expect(find({ nature: ["fate"] })).toEqual(expect.arrayContaining(["phoenix", "stalkinghorse", "heir"]));
    expect(find({ nature: ["immune"] })).toEqual(["stalwart"]);
    expect(profileOf("stalwart").day).toEqual([]);
    expect(find({ night: ["move"], touches: ["own"] })).toEqual(expect.arrayContaining(["stablemate", "nomad", "ostler"]));
    expect(find({ night: ["see"], touches: ["players"] })).toContain("denkeeper");
    expect(find({ night: ["sleep"] })).toEqual(expect.arrayContaining(["chiron", "signet"]));
    expect(find({ night: ["learn"], touches: ["players"], nature: ["ally"] })).toEqual(expect.arrayContaining(["moonsage", "hush", "counterfeiter", "whisperer"])); // allies are told the Werewolves
    expect(find({ night: ["mark"] })).toEqual(expect.arrayContaining(["cuckoo", "oxpecker", "biter"]));
  });

  it("does not file a card by a step that only happens in some games", () => {
    // The lone wolf's scent and the Phoenix's rule-gated kin step.
    expect(profileOf("werewolf").night.some(d => d.verb === "see" && d.zone === "players")).toBe(false);
    expect(profileOf("phoenix").night).toEqual([{ verb: "sleep" }]);
  });

  it("ORs values within a facet and ANDs facets; counts what a chip would show", () => {
    const a = find({ night: ["copy"] }), b = find({ night: ["mark"] });
    expect(find({ night: ["copy", "mark"] }).length).toBe(a.length + b.length);
    expect(find({ night: ["copy"], day: ["vote"] })).toEqual([]);
    expect(countWith(ids, {}, "night", "copy")).toBe(3);
    const s = toggle(toggle({}, "night", "copy"), "night", "copy");
    expect(s.night).toEqual([]);
  });
});
