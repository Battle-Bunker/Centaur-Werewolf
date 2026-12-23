/**
 * Roster candidates (docs/research/roster-candidates.json): validates the file against shared/roles.ts and recomputes
 * every candidate's `dealClasses`, the exact probabilities of the classes of DEAL a deck produces (which cards land in
 * the centre, every centre equally likely). No play is involved: it is the free pre-screen for draw-robustness.
 *
 *   npx tsx sim/research/roster-candidates.ts            validate, recompute, rewrite the JSON in place
 *   npx tsx sim/research/roster-candidates.ts --check    validate only (exit 1 on a problem or a stale dealClasses)
 *   npx tsx sim/research/roster-candidates.ts --table    print the deal-class table (markdown)
 *
 * A proposed role (not yet in shared/roles.ts) is read from the file's `proposedRoles` (team and tags), so a
 * "needs-roles" candidate gets its classes too. What the classes do NOT see: the night (movers, copiers, bites other
 * than the Alpha's lone bite, disguises). They describe the table as dealt.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { ROLE } from "../../shared/roles";
import { DEFAULT_RULES } from "../../shared/settings";

const FILE = resolve("docs/research/roster-candidates.json");
type Team = "centaur" | "werewolf" | "pyre" | "loner";
interface Proposed { id: string; team: Team; tags: string[] }
interface Candidate { id: string; players: number; center: number; deck: string[]; rules: Record<string, unknown>; status: string; needsRoles?: string[]; dealClasses?: Record<string, number> }

const doc = JSON.parse(readFileSync(FILE, "utf8")) as { proposedRoles: Proposed[]; candidates: Candidate[] };
const proposed = new Map(doc.proposedRoles.map(r => [r.id, r]));
const info = (id: string): { team: Team; tags: string[] } | undefined => (ROLE[id] ? { team: ROLE[id].team as Team, tags: ROLE[id].tags } : proposed.get(id));
/** Centaur-team cards whose night gives a look at a player's card or a count: the table's sources of hard information. */
const INFO = new Set(["sage", "rustler", "notary", "herder", "echo", "cutpurse", "outrider", "assayer", "augur", "apprentice"]);

/** Cards that move cards without looking at what they move: two or more in a deck need a Sentry (R5-2). */
const BLIND_MOVERS = new Set(["spooker", "drover", "pickpocket", "latecomer", "prowler", "nightpickpocket"]);
const problems: string[] = [];
function classes(c: Candidate): Record<string, number> {
  const n = c.deck.length, k = c.center;
  const acc: Record<string, number> = {};
  let total = 0;
  const add = (key: string, v = 1) => { acc[key] = (acc[key] ?? 0) + v; };
  const idx: number[] = [];
  const visit = (start: number) => {
    if (idx.length === k) {
      total++;
      const centre = new Set(idx);
      const held = c.deck.filter((_, i) => !centre.has(i)), away = c.deck.filter((_, i) => centre.has(i));
      const t = (id: string) => info(id)!;
      let wolves = held.filter(id => t(id).tags.includes("wolf")).length;
      let w = held.filter(id => t(id).team === "werewolf").length, p = held.filter(id => t(id).team === "pyre").length, ce = held.filter(id => t(id).team === "centaur").length;
      // A Whelp becomes a Werewolf when nobody holds one; a lone Alpha bites one player (taken here from the Centaurs).
      if (!wolves && held.some(id => t(id).tags.includes("wolfHeir") || ROLE[id]?.heir === "werewolf")) wolves = 1;
      const pack = held.filter(id => t(id).tags.includes("pack"));
      if (pack.length === 1 && t(pack[0]).tags.includes("loneBite") && ce > 0) { w++; ce--; }
      const phoenix = held.some(id => t(id).tags.includes("phoenix")) || held.some(id => ROLE[id]?.heir === "phoenix");
      const pyreInDeck = c.deck.some(id => t(id).team === "pyre");
      const noInfo = !held.some(id => INFO.has(id)) && !(held.includes("apprentice") && away.includes("sage"));
      const flags = { noWolfHeld: wolves === 0, wolfParity: w * 2 >= c.players, centaursOutvoted: ce <= w, noInfoHeld: noInfo };
      add(wolves === 0 ? "wolves0" : wolves === 1 ? "wolves1" : "wolves2plus");
      if (pack.length === 1) add("lonePack");
      for (const [f, on] of Object.entries(flags)) if (on) add(f);
      if (pyreInDeck) { if (!p) add("pyreAbsent"); if (p && !phoenix) add("pyreWithoutPhoenix"); }
      if (Object.values(flags).some(Boolean)) add("structuralFlag");
      if (wolves === 0 || (pyreInDeck && !p)) add("absent");
      add("meanWolfTeamHands", w); add("meanPyreHands", p); add("meanCentaurHands", ce);
      return;
    }
    for (let i = start; i < n; i++) { idx.push(i); visit(i + 1); idx.pop(); }
  };
  visit(0);
  const out: Record<string, number> = {};
  const keys = ["wolves0", "wolves1", "wolves2plus", "lonePack", "noWolfHeld", "wolfParity", "centaursOutvoted", "noInfoHeld", "pyreAbsent", "pyreWithoutPhoenix", "structuralFlag", "absent", "meanWolfTeamHands", "meanCentaurHands", "meanPyreHands"];
  for (const key of keys) if (key in acc || !key.startsWith("pyre")) out[key] = Math.round(((acc[key] ?? 0) / total) * 1000) / 1000;
  out.absentShare = out.absent; delete out.absent;
  return out;
}

const seen = new Set<string>();
for (const c of doc.candidates) {
  if (seen.has(c.id)) problems.push(`${c.id}: duplicate id`);
  seen.add(c.id);
  if (c.deck.length !== c.players + c.center) problems.push(`${c.id}: ${c.deck.length} cards for ${c.players} players + ${c.center} centre`);
  const unknown = c.deck.filter(id => !info(id));
  if (unknown.length) problems.push(`${c.id}: unknown roles ${unknown.join(", ")}`);
  const notBuilt = [...new Set(c.deck.filter(id => !ROLE[id]))];
  if (c.status === "ready" && notBuilt.length) problems.push(`${c.id}: marked ready but needs ${notBuilt.join(", ")}`);
  if (c.status === "needs-roles" && JSON.stringify([...(c.needsRoles ?? [])].sort()) !== JSON.stringify([...notBuilt].sort())) problems.push(`${c.id}: needsRoles should be ${JSON.stringify(notBuilt)}`);
  for (const r of Object.keys(c.rules)) if (!(r in DEFAULT_RULES)) problems.push(`${c.id}: unknown rule ${r}`);
  if (c.deck.includes("herder") && !c.deck.some(id => ["strayherder", "greyherder"].includes(id))) problems.push(`${c.id}: a Herder without a Stray Herder`);
  // R5-2 (22 Nov, CR-24): an unseen move of a read card is undiscoverable without a movement witness.
  const blind = c.deck.filter(id => BLIND_MOVERS.has(id));
  if (blind.length >= 2 && !c.deck.includes("sentry")) problems.push(`${c.id}: ${blind.length} blind movers (${blind.join(", ")}) and no Sentry`);
}
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }

if (process.argv.includes("--table")) {
  const pct = (x?: number) => (x === undefined ? "-" : `${Math.round(x * 100)}%`);
  console.log("| Candidate | P | no wolf | one wolf | 2+ wolves | Centaurs outvoted | no info held | Pyre absent | any flag | hands W / C / P |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const c of doc.candidates) { const d = classes(c); console.log(`| ${c.id} | ${c.players} | ${pct(d.wolves0)} | ${pct(d.wolves1)} | ${pct(d.wolves2plus)} | ${pct(d.centaursOutvoted)} | ${pct(d.noInfoHeld)} | ${pct(d.pyreAbsent)} | ${pct(d.structuralFlag)} | ${d.meanWolfTeamHands.toFixed(1)} / ${d.meanCentaurHands.toFixed(1)} / ${d.meanPyreHands.toFixed(1)} |`); }
} else if (process.argv.includes("--check")) {
  const stale = doc.candidates.filter(c => JSON.stringify(c.dealClasses) !== JSON.stringify(classes(c))).map(c => c.id);
  if (stale.length) { console.error(`stale dealClasses: ${stale.join(", ")} (run without --check)`); process.exit(1); }
  console.log(`ok: ${doc.candidates.length} candidates, ${doc.proposedRoles.length} proposed roles`);
} else {
  for (const c of doc.candidates) c.dealClasses = classes(c);
  writeFileSync(FILE, JSON.stringify(doc, null, 1) + "\n");
  console.log(`rewrote ${FILE}: ${doc.candidates.length} candidates`);
}
