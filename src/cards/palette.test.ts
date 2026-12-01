import { describe, expect, it } from "vitest";
import { ROLES } from "../../shared/roles";
import { TEAM_COLOUR } from "./palette";
import { SILHOUETTES } from "./RoleArt";
import { validatePalette } from "./validate";

describe("card palette", () => {
  it("passes the validator", () => expect(validatePalette().map(p => p.text)).toEqual([]));
  it("every role has a short card description of a few words", () => {
    for (const r of ROLES) {
      const words = r.card.trim().split(/\s+/).length;
      expect(words, r.id).toBeGreaterThanOrEqual(3);
      expect(words, r.id).toBeLessThanOrEqual(8);
      expect(r.card.length, r.id).toBeLessThanOrEqual(44);
    }
  });
  it("every role has a silhouette", () => {
    for (const r of ROLES) expect(SILHOUETTES[r.id]?.d.length ?? 0, r.id).toBeGreaterThan(100);
  });
  it("the site's day-theme team tokens match the card letters", async () => {
    // node:fs without @types/node (the app's tsconfig is browser-only).
    const fs = (await import(/* @vite-ignore */ ["node", "fs"].join(":"))) as { readFileSync(p: URL, enc: string): string };
    const css = fs.readFileSync(new URL("../styles/base.css", import.meta.url), "utf8");
    for (const [team, hex] of Object.entries(TEAM_COLOUR)) expect(css, team).toMatch(new RegExp(`--team-${team}: ${hex};`));
  });
});
