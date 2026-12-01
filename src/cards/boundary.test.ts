/**
 * The rule "a role in icon form is always a RoleIcon" (docs/design/avatars.md, section 9), kept by the build:
 *
 * - the drawing primitives (RoleArt.tsx: thumbSrc, CardFace, CardBackFace, the silhouettes), the gradients
 *   (palette.ts) and the preview layer (rolePreview.tsx) are internal to src/cards. Nothing outside src/cards may
 *   import them; role art reaches feature code only through RoleIcon.tsx (an icon, with its preview built in) and
 *   RoleDetail.tsx (the full form);
 * - inside src/cards, only the named files may use them;
 * - only RoleIcon may mark an element as a role icon, and it always does: there is no prop that leaves the mark off.
 */
import { describe, expect, it } from "vitest";

/** Every source file under src, as text, by its path from src ("components/Table.tsx"). */
const RAW = import.meta.glob("../**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const all = Object.entries(RAW).map(([file, text]) => ({ file: file.replace(/^\.\.\//, "").replace(/^\.\//, "cards/"), text }));
const imports = (text: string) => [...text.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map(m => m[1]);

/** What feature code may import from src/cards. */
const PUBLIC = /\/cards\/(RoleIcon|RoleDetail|CardSheet)$/;
/** Who may import each internal module, inside src/cards. */
const INTERNAL: Record<string, string[]> = {
  RoleArt: ["cards/RoleIcon.tsx", "cards/RoleDetail.tsx", "cards/CardSheet.tsx", "cards/palette.test.ts"],
  palette: ["cards/RoleArt.tsx", "cards/validate.ts", "cards/palette.test.ts", "cards/colour.ts"],
  rolePreview: ["cards/RoleIcon.tsx"],
};

describe("role icons: one component, enforced", () => {
  it("reads the whole of src", () => {
    expect(all.length).toBeGreaterThan(40);
    for (const f of ["components/Table.tsx", "palette/Palette.tsx", "cards/RoleIcon.tsx", "main.tsx"]) expect(all.some(x => x.file === f), f).toBe(true);
  });
  it("nothing outside src/cards imports the card primitives, the role art or the preview layer", () => {
    const bad = all.filter(f => !f.file.startsWith("cards/")).flatMap(f => imports(f.text).filter(i => /(^|\/)cards\//.test(i) && !PUBLIC.test(i)).map(i => `${f.file} imports ${i}`));
    expect(bad).toEqual([]);
  });
  it("nothing outside src/cards names a primitive or draws role art itself", () => {
    const bad = all.filter(f => !f.file.startsWith("cards/")).flatMap(f => ([...f.text.matchAll(/\b(thumbSrc|CardFace|CardBackFace|SILHOUETTES|ROLE_ART|cardTones|installRolePreview)\b|silhouettes\/|data-role-icon/g)]).map(m => `${f.file} uses ${m[0]}`));
    expect(bad).toEqual([]);
  });
  it("inside src/cards, only the icon, the full form and the contact sheet use the primitives", () => {
    const bad = all.filter(f => f.file.startsWith("cards/")).flatMap(f => imports(f.text).flatMap(i => {
      const name = /^\.\/(\w+)$/.exec(i)?.[1] ?? "";
      return INTERNAL[name] && !INTERNAL[name].includes(f.file) ? [`${f.file} imports ${i}`] : [];
    }));
    expect(bad).toEqual([]);
  });
  it("the contact sheet (development only) is the one thing outside src/cards allowed to see CardSheet, from main.tsx", () => {
    const users = all.filter(f => !f.file.startsWith("cards/") && imports(f.text).some(i => /\/cards\/CardSheet$/.test(i))).map(f => f.file);
    expect(users.filter(f => f !== "main.tsx")).toEqual([]);
  });
  it("RoleIcon always marks its element, and only RoleIcon does", () => {
    const icon = all.find(f => f.file === "cards/RoleIcon.tsx")!.text;
    // Both forms spread the mark; no prop of RoleIcon can remove it.
    expect(icon.match(/\{\.\.\.mark\}/g)?.length).toBe(2);
    expect(icon).toMatch(/const mark = \{ \[ICON_ATTR\]: role \};/);
    expect(icon).toMatch(/^installRolePreview\(\);$/m);
    const markers = all.filter(f => !f.file.endsWith(".test.ts") && /ICON_ATTR/.test(f.text)).map(f => f.file).sort();
    expect(markers).toEqual(["cards/RoleIcon.tsx", "cards/rolePreview.tsx"]);
  });
  it("the full form takes a role and nothing about a table", () => {
    for (const name of ["cards/RoleDetail.tsx", "cards/rolePreview.tsx", "cards/RoleIcon.tsx"]) {
      const bad = imports(all.find(f => f.file === name)!.text).filter(i => /app\/(store|knowledge|session|night)|convex/.test(i));
      expect(bad, name).toEqual([]);
    }
  });
});
