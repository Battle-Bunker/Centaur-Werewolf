/**
 * The rule "a role icon's only tooltip is its preview" (docs/design/avatars.md, section 9), kept by the build.
 *
 * A native `title` tooltip appears whenever the pointer rests on the element that carries it OR on anything inside
 * it, so a `title` on an ancestor of a role icon pops up over the icon's rich preview. This test reads the JSX of
 * every component under src and fails when:
 *
 * - RoleIcon (or the card primitives it draws with) renders or accepts a `title`;
 * - an element with a `title` has a role icon anywhere inside it: a `<RoleIcon>`, or any component that (through
 *   however many components) renders one;
 * - an element with a `title` sits inside a control whose own content is a role icon (a role chip, a gallery card, a
 *   deck tile): the whole of such a control opens the preview, so every tooltip inside it would join it.
 *
 * It is a static reading (no browser), so it sees what the source nests, not what `children` or a prop carries in;
 * the browser check in docs/design/avatars.md covers the rendered page.
 */
import { describe, expect, it } from "vitest";

const RAW = import.meta.glob("../**/*.tsx", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const files = Object.entries(RAW).map(([file, text]) => ({ file: file.replace(/^\.\.\//, "").replace(/^\.\//, "cards/"), text }));

interface El { tag: string; attrs: Set<string>; role?: string; kids: El[]; parent: El | null; line: number }

/** The index just past the expression that opens with `{` at `i` (strings and template literals understood). */
function skipBraces(s: string, i: number): number {
  let depth = 0;
  for (; i < s.length; i++) {
    const c = s[i];
    if (c === "{") depth++;
    else if (c === "}") { if (--depth === 0) return i + 1; }
    else if (c === '"' || c === "'") { const end = s.indexOf(c, i + 1); i = end < 0 ? s.length : end; }
    else if (c === "`") i = skipTemplate(s, i) - 1;
  }
  return i;
}
function skipTemplate(s: string, i: number): number {
  for (i++; i < s.length; i++) {
    if (s[i] === "\\") i++;
    else if (s[i] === "`") return i + 1;
    else if (s[i] === "$" && s[i + 1] === "{") i = skipBraces(s, i + 1) - 1;
  }
  return i;
}

/** Every JSX element of a piece of source, as a forest. Fragments are transparent; JSX inside an attribute is not read. */
function parse(src: string, lineOf: (i: number) => number): El[] {
  const roots: El[] = [];
  let at = null as El | null;
  for (let i = 0; i < src.length; i++) {
    if (src[i] !== "<") continue;
    const close = /^<\/([A-Za-z][\w.]*)\s*>/.exec(src.slice(i, i + 80));
    if (close) {
      let e: El | null = at;
      while (e && e.tag !== close[1]) e = e.parent;
      if (e) at = e.parent;
      i += close[0].length - 1;
      continue;
    }
    // A tag opens after something that is not a name (`useRef<T>`, `a<b`) and starts with a letter.
    if (!/[A-Za-z]/.test(src[i + 1] ?? "") || /[\w)\]]/.test(src[i - 1] ?? " ")) continue;
    const name = /^[A-Za-z][\w.]*/.exec(src.slice(i + 1, i + 80))![0];
    const el: El = { tag: name, attrs: new Set(), kids: [], parent: at, line: lineOf(i) };
    let j = i + 1 + name.length, selfClosing = false, ok = false;
    while (j < src.length) {
      const c = src[j];
      if (c === ">") { ok = true; j++; break; }
      if (c === "/" && src[j + 1] === ">") { ok = true; selfClosing = true; j += 2; break; }
      if (c === "{") { j = skipBraces(src, j); continue; }
      if (c === '"' || c === "'") { const end = src.indexOf(c, j + 1); j = end < 0 ? src.length : end + 1; continue; }
      const attr = /^[A-Za-z_][\w-]*/.exec(src.slice(j, j + 60));
      if (attr) {
        el.attrs.add(attr[0]);
        j += attr[0].length;
        if (attr[0] === "role") el.role = /^=\s*"([^"]*)"/.exec(src.slice(j, j + 40))?.[1];
        continue;
      }
      if (c === "<" || c === ";") break; // not a tag after all (a comparison, a generic)
      j++;
    }
    if (!ok) continue;
    (at ? at.kids : roots).push(el);
    if (!selfClosing) at = el;
    i = j - 1;
  }
  return roots;
}

/** The components of a file: each top-level function or const, with the JSX it renders. */
function components(text: string) {
  const starts = [...text.matchAll(/^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\s+|const\s+)([A-Za-z_]\w*)/gm)];
  const lineOf = (base: number) => (i: number) => text.slice(0, base + i).split("\n").length;
  return starts.map((m, k) => {
    const from = m.index!, to = k + 1 < starts.length ? starts[k + 1].index! : text.length;
    return { name: m[1], roots: parse(text.slice(from, to), lineOf(from)) };
  });
}
const walk = (els: El[], fn: (e: El) => void) => { for (const e of els) { fn(e); walk(e.kids, fn); } };
const some = (els: El[], pred: (e: El) => boolean): boolean => els.some(e => pred(e) || some(e.kids, pred));

const parsed = files.filter(f => !f.file.endsWith("CardSheet.tsx")).map(f => ({ file: f.file, comps: components(f.text) }));
/** Components that render a role icon, directly or through other components. */
const iconTags = new Set(["RoleIcon"]);
for (let grew = true; grew;) {
  grew = false;
  for (const f of parsed) for (const c of f.comps) {
    if (!iconTags.has(c.name) && /^[A-Z]/.test(c.name) && some(c.roots, e => iconTags.has(e.tag))) { iconTags.add(c.name); grew = true; }
  }
}
/** Components whose `title` prop is a heading, not a tooltip. */
const NOT_A_TOOLTIP = new Set(["Modal"]);
const hasTooltip = (e: El) => e.attrs.has("title") && !NOT_A_TOOLTIP.has(e.tag);
const isControl = (e: El) => e.tag === "button" || e.tag === "a" || e.tag === "summary" || e.tag === "label" || ["button", "option", "tab", "radio", "menuitem"].includes(e.role ?? "");

describe("role icons: no native tooltip beside the preview", () => {
  it("reads the components (the parser sees what it should)", () => {
    expect(parsed.length).toBeGreaterThan(25);
    for (const name of ["Card", "RoleCard", "Pin", "TurnHead", "ResultSeat", "DeckRoleRow", "Table", "Palette"]) expect(iconTags.has(name), name).toBe(true);
    for (const name of ["Avatar", "CommandButton", "CountdownRing", "TeamBadge"]) expect(iconTags.has(name), name).toBe(false);
    // And it does see titles where they are allowed.
    const titled = parsed.flatMap(f => f.comps.flatMap(c => { const out: string[] = []; walk(c.roots, e => { if (hasTooltip(e)) out.push(`${f.file}:${e.tag}`); }); return out; }));
    expect(titled.length).toBeGreaterThan(30);
    expect(titled).toContain("components/Table.tsx:span");
  });
  it("RoleIcon and the card primitives neither render nor accept a title", () => {
    for (const name of ["cards/RoleIcon.tsx", "cards/RoleArt.tsx", "cards/RoleDetail.tsx", "cards/rolePreview.tsx"]) {
      const text = files.find(f => f.file === name)!.text;
      expect(text.match(/\btitle\s*(=|\?:|:\s*string)/g) ?? [], name).toEqual([]);
    }
    expect(files.find(f => f.file === "cards/RoleIcon.tsx")!.text).not.toMatch(/\.\.\.(rest|props)\b/);
  });
  it("no element with a title has a role icon inside it", () => {
    const bad: string[] = [];
    for (const f of parsed) for (const c of f.comps) walk(c.roots, e => {
      if (hasTooltip(e) && some(e.kids, k => iconTags.has(k.tag))) bad.push(`${f.file}:${e.line} <${e.tag} title> in ${c.name} has a role icon inside it`);
    });
    expect(bad).toEqual([]);
  });
  it("no element with a title sits inside a control that is a role icon's (the whole control opens the preview)", () => {
    const bad: string[] = [];
    for (const f of parsed) for (const c of f.comps) walk(c.roots, e => {
      if (isControl(e) && e.kids.some(k => k.tag === "RoleIcon") && (some(e.kids, hasTooltip) || hasTooltip(e))) bad.push(`${f.file}:${e.line} <${e.tag}> in ${c.name} is a role icon's control and has a title in it`);
    });
    expect(bad).toEqual([]);
  });
});
