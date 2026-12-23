/**
 * The night rules: the whole night is planned in one phase and then plays at once, so every decision is written here
 * in advance and nothing is asked live.
 *
 * What is on show grows only as the player asks for it:
 *   1. The choice itself. What an earlier step will have told is a choice like any other ("The Phoenix"), first in line.
 *   2. Once such a choice is made, one line for each case it leaves open and this deck allows: there is none, there are
 *      several. The line says what will happen and offers something else.
 *   3. "Depends on what I see / learn" unfolds the conditions; a case written there adds an "Otherwise". Inside a case,
 *      "and…" joins another condition and "a particular player…" lists the seats.
 * What the deck rules out is never offered, and a step under a table rule that is off is not shown.
 *
 * A target may also be a RULE: "at random", optionally leaving out the players you are told of tonight (your pack) or
 * the cards you have looked at, for a choice that depends on what you only learn as the night resolves. A card belongs
 * to at most one branch. Whatever is left without a rule is decided at random.
 *
 * Copiers (a step with the `adopt` effect) copy first: choosing the card makes the copy at once. Then the card they
 * became is shown with its own steps and the same editor (rules sent with `as: <role>`).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { isAuto, legalTargets, targetVars, uncovered, type Decision, type LogEntry, type Plan, type Progress, type RandomPick, type StepPlan } from "../../shared/engine";
import { NIGHT_ACTION } from "../../shared/nightActions";
import { holds, isVar, varsFor, type Cond, type NightVar, type Target, type VarRef } from "../../shared/nightVars";
import { aRole, condSource, legalRoles, pickCount, ROLE, roleName, sameSlot, TEAM_NAME, type RoleDef, type RoleId, type Shape, type Slot, type StepDef } from "../../shared/roles";
import { requiredCards } from "../../shared/mustDeal";
import { condLabel, decisionLabel, describe, oneLabel, slotLabel, targetLabel, varLabel, viaLabel } from "../../shared/text";
import { myNight } from "../app/night";
import { reducedMotion, useApp, useNow, type View } from "../app/store";
import { actsAtNight, isCopier, TEAMS } from "../app/teams";
import { Avatar, Card, CommandButton } from "./bits";
import { IconCheck, IconClock, IconEye, IconMirror, IconPlus, IconX } from "./icons";
import { CardBack, RoleIcon } from "../cards/RoleIcon";

/** `look`: the row has a condition on the card seen (its `roles`, perhaps none ticked yet). */
interface Row { look: boolean; roles: RoleId[]; when: Cond[]; decision?: Decision }
interface Draft { branches: Row[]; otherwise?: Decision }
type Focus = number | "else";

const sameTarget = (a: Target, b: Target) => (isVar(a) || isVar(b) ? isVar(a) && isVar(b) && a.var === b.var && a.except === b.except : sameSlot(a, b));
const sameRole = (a: RoleId | VarRef | undefined, b: RoleId | VarRef | undefined) => (isVar(a) || isVar(b) ? isVar(a) && isVar(b) && a.var === b.var : a === b);
const sameDecision = (a: Decision | undefined, b: Decision) =>
  !!a && a.kind === b.kind && (a.kind !== "pick" || (b.kind === "pick" && sameRole(a.role, b.role) && JSON.stringify(a.random ?? null) === JSON.stringify(b.random ?? null) && a.targets.length === b.targets.length && a.targets.every((t, i) => sameTarget(t, b.targets[i])))) && (a.kind !== "name" || (b.kind === "name" && sameRole(a.role, b.role)));
/** A condition still being filled in (no card or team ticked) does not count yet. */
const complete = (c: Cond) => !("roles" in c && !c.roles.length) && !("teams" in c && !c.teams.length);
const rowReady = (b: Row) => (b.look || b.when.length > 0) && (!b.look || b.roles.length > 0) && b.when.every(complete);
const toPlan = (d: Draft): StepPlan => ({ branches: d.branches.flatMap(b => (rowReady(b) && b.decision ? [{ ...(b.look ? { roles: b.roles } : {}), ...(b.when.length ? { when: b.when } : {}), decision: b.decision }] : [])), ...(d.otherwise ? { otherwise: d.otherwise } : {}) });
const toDraft = (p: StepPlan | undefined): Draft => ({ branches: p?.branches.map(b => ({ look: !!b.roles?.length, roles: b.roles ?? [], when: b.when ?? [], decision: b.decision })) ?? [], otherwise: p?.otherwise });
/** A plan as text with its keys in order: the server returns them sorted, and an echo of what was sent must read as the same plan (else unfinished rows are lost). */
const canon = (x: unknown): string => JSON.stringify(x, (_k, y: unknown) => (y && typeof y === "object" && !Array.isArray(y) ? Object.fromEntries(Object.entries(y).sort(([a], [b]) => (a < b ? -1 : 1))) : y));
const isEmpty = (p: StepPlan) => !p.branches.length && !p.otherwise;
const FRESH: Progress = { step: 0, picks: {}, seen: {}, done: false };

/** Bring the step being decided live into view, once. */
const scrollToLive = (el: HTMLElement | null) => {
  if (!el || el.dataset.shown) return;
  el.dataset.shown = "1";
  el.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
};

/** The table's shape as the engine's legality checks want it. */
export function useShape(v: View): Shape {
  return useMemo(() => ({ players: v.players.length, center: v.settings.centerCount, deck: v.settings.deck }), [v.players.length, v.settings.centerCount, v.settings.deck]);
}

export function PlanBuilder() {
  const { view } = useApp();
  const now = useNow(1000);
  const v = view!, game = v.game!, mine = game.mine!;
  const role = ROLE[mine.dealt];
  const n = myNight(v)!;
  const outcomes = useMemo(() => [...new Set(v.settings.deck)], [v.settings.deck]);
  const shape = useShape(v);
  const copier = isCopier(role.id);
  const ownOpen = v.context.openSteps;
  const adoptPlan = ((mine.adoptPlans ?? {}) as Record<RoleId, Plan>)[n.became ?? ""] ?? {};
  const ruled = (plan: Plan, ids: string[]) => ids.every(id => { const p = plan[id] as StepPlan | undefined; return p && !uncovered(p, outcomes).length; });
  const copyOpen = n.copyActs ? (ROLE[n.became!].steps ?? []).filter(st => !isAuto(st)).map(st => st.id) : [];
  const allRuled = ruled(mine.plan, ownOpen) && ruled(adoptPlan, copyOpen) && !(copier && !n.became);

  if (!role.steps?.length) return (
    <div className="plan-status is-sleep">
      <b>You sleep through the night.</b>
      <span>Nothing to decide: say you are ready. {role.vote ? "Your card matters at the vote." : role.chat || role.dayPower ? "Your card's power is for the day." : ""}</span>
      <CommandButton id="night.ready" args={{ ready: !mine.planReady }} variant={mine.planReady ? "quiet" : "primary"} className="plan-ready">{mine.planReady ? "Not ready after all" : "I am ready"}</CommandButton>
    </div>
  );
  const secs = Math.max(0, Math.ceil((game.planEndsAt - now) / 1000));
  const status = mine.planReady ? { tone: "queued", head: "You are ready.", sub: "The night plays as soon as everyone is ready, or when the time is up. You can still change your rules." }
    : copier && !n.became ? { tone: "awake", head: `Choose what to copy · ${secs}s`, sub: "Your copy is made the moment you choose, and cannot be changed. Then you write the rules of the card you copied." }
    : allRuled ? { tone: "queued", head: `Your rules are set · ${secs}s`, sub: "The whole night plays at once when planning ends. You can still change them." }
    : { tone: "todo", head: `Write your night rules · ${secs}s`, sub: "Nothing is asked later: a step left without a rule is decided at random." };
  const ownPublishes = ownOpen.length > 0;
  return (
    <div className="plan">
      <div className={`plan-status is-${status.tone}`} aria-live="polite">
        {status.tone === "awake" ? <span className="plan-pulse" aria-hidden /> : status.tone === "queued" ? <IconCheck size={18} /> : <IconClock size={18} />}
        <div><b>{status.head}</b>{status.sub && <span>{status.sub}</span>}</div>
      </div>
      <Steps v={v} role={role} plan={mine.plan} progress={mine.progress} open={ownOpen} outcomes={outcomes} shape={shape} publish={ownPublishes} journal={mine.journal.filter(e => e.role === role.id)} />
      {copier && <CopyPlans v={v} outcomes={outcomes} shape={shape} publish={!ownPublishes} />}
      <CommandButton id="night.ready" args={{ ready: !mine.planReady }} variant={mine.planReady ? "quiet" : "primary"} className="plan-ready">{mine.planReady ? "Not ready after all" : "I am ready"}</CommandButton>
    </div>
  );
}

/** One role's steps: done ones with their results, automatic ones, and an editor for each one still to decide. */
function Steps({ v, role, as, plan, progress, open, outcomes, shape, publish, journal }: {
  v: View; role: RoleDef; as?: RoleId; plan: Plan; progress: Progress; open: string[]; outcomes: RoleId[]; shape: Shape; publish: boolean; journal: LogEntry[];
}) {
  const game = v.game!, mine = game.mine!;
  const steps = role.steps ?? [];
  /** A step under a table rule that is off never happens here: it is not shown. */
  const off = (s: StepDef) => !!s.ifRule && !v.settings.rules[s.ifRule as keyof typeof v.settings.rules];
  const firstOpen = steps.findIndex((s, i) => i >= progress.step && open.includes(s.id));
  return (
    <>
      {steps.map((step, i) => {
        if (off(step)) return null;
        const n = steps.slice(0, i).filter(s => !off(s)).length + 1;
        const results = journal.filter(e => e.step === step.id);
        const done = progress.done || i < progress.step;
        const editable = !done && open.includes(step.id);
        const p = plan[step.id] as StepPlan | undefined;
        // The one step decided on the spot: a copier's copy, made the moment it is chosen.
        const live = editable && step.effects.some(e => e.kind === "adopt");
        const state = done ? "done" : !editable ? "auto" : live ? "live" : p && !uncovered(p, outcomes).length ? "queued" : p ? "partial" : "open";
        return (
          <section key={`${as ?? ""}:${step.id}`} ref={live ? scrollToLive : undefined} className={`step is-${state}`} aria-label={`Step ${n}: ${step.title}`}>
            <header className="step-head">
              <span className="step-n">{done ? <IconCheck size={14} strokeWidth={2.4} /> : n}</span>
              <h3>{step.title}</h3>
              <span className={`step-pill pill-${state}`} title={state === "auto" && isAuto(step) ? "Happens by itself when the night plays." : undefined}>{{ done: "Done", auto: isAuto(step) ? "Automatic" : "Waiting", live: "Choose now", queued: "Rule set", partial: "Partly set", open: "Left to chance" }[state]}</span>
            </header>
            {!done && (step.onlyIfAlone || step.ifNotDealt || step.unlessCopied || step.insteadOf || step.onlyAfter) && (
              <p className="step-note">
                {step.onlyIfAlone && "Only happens if no other player was dealt a card like yours. "}
                {step.ifNotDealt && `Only happens if no other player was dealt ${aRole(step.ifNotDealt)} (or a card that passes for one). `}
                {step.unlessCopied && "Only happens if your first look did not make you a copy. "}
                {step.insteadOf && "Only happens if you decline the step before. "}
                {step.onlyAfter && "Only happens if you do the step before. "}
              </p>
            )}
            {done && <StepResults results={results} v={v} seat={mine.seat} step={step} />}
            {!done && !editable && !isAuto(step) && <p className="step-note">Nothing to decide here.</p>}
            {editable && <StepEditor key={`${v.round}:${as ?? ""}:${step.id}`} v={v} role={role} as={as} step={step} plan={plan} progress={progress} outcomes={outcomes} shape={shape} publish={publish && i === firstOpen} live={live} />}
          </section>
        );
      })}
    </>
  );
}

/** The copier's second part: once it has copied, the card it became, with that card's steps to write rules for. */
function CopyPlans({ v, outcomes, shape, publish }: { v: View; outcomes: RoleId[]; shape: Shape; publish: boolean }) {
  const game = v.game!, mine = game.mine!;
  const n = myNight(v)!;
  const own = ROLE[mine.dealt];
  const adoptPlans = (mine.adoptPlans ?? {}) as Record<RoleId, Plan>;
  if (!n.became) {
    const pool = own.steps?.some(s => s.pick?.pools.includes("center")) ? "a centre card" : "another player's card";
    return (
      <section className="copy">
        <header className="copy-head"><IconMirror size={18} /><div><span className="eyebrow">Then, as your copy</span><h3>The card you copy</h3></div></header>
        <p className="step-note">Choose {pool} above. You become what it truly is, at once, and its steps appear here for you to write rules for in the time that is left. If you have not chosen when planning ends, a card is copied at random.</p>
      </section>
    );
  }
  const b = ROLE[n.became];
  const where = (b.night ?? []).map(a => NIGHT_ACTION[a]).filter(a => !a.group).map(a => `right after “${a.name}”`).concat((b.night ?? []).map(a => NIGHT_ACTION[a]).filter(a => a.group).map(a => `with “${a.name}”`));
  const open = (b.steps ?? []).filter((st, i) => i >= (mine.adoptProgress ?? FRESH).step && !isAuto(st) && v.context.adoptOpen.includes(b.id)).map(st => st.id);
  return (
    <section className="copy is-became">
      <header className="copy-head">
        <IconMirror size={18} />
        <div><span className="eyebrow">Your copy</span><h3>You became the {b.name}</h3></div>
        <RoleIcon role={b.id} className="copy-art" />
      </header>
      <p className="step-note">{n.copyActs ? `You act as the ${b.name}: ${where.join(", ")} in the night order.` : isCopier(b.id) ? `You copied another copier's card: you are on its team and have nothing more to do tonight.` : actsAtNight(b) ? "It has nothing to decide tonight." : `The ${b.name} has no night action. Its powers, if any, are yours in the day.`}</p>
      {n.copyActs && <Steps v={v} role={b} as={b.id} plan={adoptPlans[b.id] ?? {}} progress={mine.adoptProgress ?? FRESH} open={open} outcomes={outcomes} shape={shape} publish={publish} journal={mine.journal.filter(e => e.role === b.id)} />}
    </section>
  );
}

/** What a finished step did, with the cards it showed you turning over. */
function StepResults({ results, v, seat, step }: { results: LogEntry[]; v: View; seat: number; step: StepDef }) {
  if (!results.length) return <p className="step-note">Did not happen{step.onlyIfAlone ? ": you were not alone." : "."}</p>;
  return (
    <div className="step-results">
      {results.map((e, k) => {
        const seen = e.ev.kind === "look" && e.ev.roles ? e.ev.roles : e.ev.kind === "announce" ? e.ev.roles : e.ev.kind === "adopt" ? [e.ev.role] : null;
        return (
          <div key={k} className="result">
            {seen && <span className="result-cards">{seen.map((r, j) => <Card key={j} role={r} size={54} reveal flipDelay={150 + j * 200} />)}</span>}
            <p>{safeDescribe(e, v, seat)}{viaLabel(e) && <span className="via"> · {viaLabel(e)}</span>}</p>
          </div>
        );
      })}
    </div>
  );
}
/** A log entry as a sentence; an event kind this app does not know yet still reads as something. */
export function safeDescribe(e: LogEntry, v: View, seat: number): string {
  try { return describe(e, v, seat) ?? `${roleName(e.role)}: ${e.ev.kind}.`; } catch { return `${roleName(e.role)}: ${e.ev.kind}.`; }
}

function StepEditor({ v, role, as, step, plan, progress, outcomes, shape, publish, live }: {
  v: View; role: RoleDef; as?: RoleId; step: StepDef; plan: Plan; progress: Progress; outcomes: RoleId[]; shape: Shape; publish: boolean; live: boolean;
}) {
  const { exec, setPicker } = useApp();
  const mine = v.game!.mine!;
  const src = condSource(role, step.id);
  const seen = src ? progress.seen[src.id] : undefined;
  /** Branching is on offer while the earlier look has not happened yet. */
  const canBranch = !!src && !seen;
  /** How many each variable can hold at this table, by the public deck; one that never can is not offered. */
  const range = useMemo(() => {
    const required = requiredCards(v.settings.deck, v.settings.mustDeal).map(r => r.roles);
    return (x: NightVar) => holds(x, mine.dealt, v.settings.deck, v.players.length, required);
  }, [v.settings.deck, v.settings.mustDeal, v.players.length, mine.dealt]);
  const vars = useMemo(() => (live ? [] : varsFor(role, step.id, v.settings.rules).filter(x => range(x).max > 0)), [live, role, step.id, v.settings.rules, range]);
  /** What else a condition can test: everything learned before, but the card seen (it has its own row) and the player's own picks. */
  const condVars = vars.filter(x => !x.picked && x.id !== (src ? `${src.id}.role` : ""));
  const canRule = canBranch || condVars.length > 0;
  const count = pickCount(step, shape);
  const names = useMemo(() => legalRoles(step, shape.deck ?? [], role.id), [step, shape.deck, role.id]);
  const server = plan[step.id] as StepPlan | undefined;
  const serverJson = canon(server ?? null);
  const sent = useRef(serverJson);
  const [draft, setDraft] = useState<Draft>(() => toDraft(server));
  const [partial, setPartial] = useState<Record<string, Target[]>>({});
  const [partialRole, setPartialRole] = useState<Record<string, RoleId | VarRef>>({});
  const [focus, setFocus] = useState<Focus>("else");
  const [flash, setFlash] = useState(0);
  /** The choice of conditions is unfolded. */
  const [asking, setAsking] = useState(false);
  /** The row whose "and" is unfolded. */
  const [joining, setJoining] = useState<number | null>(null);
  useEffect(() => {
    if (serverJson === sent.current) return;
    sent.current = serverJson;
    setDraft(toDraft(server));
  }, [serverJson]); // eslint-disable-line react-hooks/exhaustive-deps

  const commit = (next: Draft) => {
    setDraft(next);
    const p = toPlan(next);
    const json = isEmpty(p) ? "null" : canon(p);
    if (json === sent.current) return;
    sent.current = json;
    if (!isEmpty(p)) setFlash(f => f + 1);
    const args = { step: step.id, ...(as ? { as } : {}) };
    void (isEmpty(p) ? exec("night.clearStep", args) : exec("night.planStep", { ...args, plan: p })).catch(() => { sent.current = serverJson; setDraft(toDraft(server)); });
  };
  const decisionAt = (at: Focus) => (at === "else" ? draft.otherwise : draft.branches[at]?.decision);
  const setAt = (d: Draft, at: Focus, dec: Decision | undefined): Draft => (at === "else" ? { ...d, otherwise: dec } : { ...d, branches: d.branches.map((b, i) => (i === at ? { ...b, decision: dec } : b)) });
  const clearPartial = (at: Focus) => { setPartial(p => ({ ...p, [String(at)]: [] })); };
  const choose = (at: Focus, d: Decision) => { clearPartial(at); commit(setAt(draft, at, sameDecision(decisionAt(at), d) ? undefined : d)); };
  /** The targets picked so far in a row, in order: the queued ones, or the ones being picked. */
  const picksAt = (at: Focus): Target[] => { const d = decisionAt(at); return d?.kind === "pick" ? d.targets : partial[String(at)] ?? []; };
  const roleAt = (at: Focus): RoleId | VarRef | undefined => { const d = decisionAt(at); return d?.kind === "pick" || d?.kind === "name" ? d.role : partialRole[String(at)]; };
  /** A pick step that also names a role is complete only with both. */
  const finish = (at: Focus, targets: Target[], named: RoleId | VarRef | undefined) => {
    if (targets.length < count || (step.names && !named)) return false;
    clearPartial(at);
    commit(setAt(draft, at, { kind: "pick", targets, ...(step.names ? { role: named } : {}) }));
    return true;
  };
  const pickTarget = (at: Focus, s: Target) => {
    setFocus(at);
    const cur = picksAt(at), named = roleAt(at);
    if (count <= 1) {
      const d: Decision = { kind: "pick", targets: [s], ...(step.names && named ? { role: named } : {}) };
      if (sameDecision(decisionAt(at), d)) { commit(setAt(draft, at, undefined)); setPartial(p => ({ ...p, [String(at)]: [] })); return; }
      if (!finish(at, [s], named)) { setPartial(p => ({ ...p, [String(at)]: [s] })); if (decisionAt(at)) commit(setAt(draft, at, undefined)); }
      return;
    }
    // A list that can hold several may be picked more than once ("both proclaimed cards"): a different card each time.
    const times = cur.filter(t => sameTarget(t, s)).length, def = isVar(s) ? vars.find(x => x.id === s.var) : undefined;
    const has = times > 0 && !(def && cur.length < count && times < range(def).max);
    const next = has ? cur.filter(t => !sameTarget(t, s)) : [...cur, s];
    if (finish(at, next, named)) return;
    setPartial(p => ({ ...p, [String(at)]: next }));
    if (decisionAt(at)) commit(setAt(draft, at, undefined));
  };
  const nameRole = (at: Focus, r: RoleId | VarRef) => {
    setFocus(at);
    if (!step.pick) return choose(at, { kind: "name", role: r });
    setPartialRole(p => ({ ...p, [String(at)]: r }));
    const now = decisionAt(at);
    if (now?.kind === "pick" && now.random) return commit(setAt(draft, at, { ...now, role: r }));
    if (!finish(at, picksAt(at), r)) { if (decisionAt(at)) commit(setAt(draft, at, undefined)); }
  };
  const setRow = (at: number, row: Partial<Row>) => commit({ ...draft, branches: draft.branches.map((b, i) => (i === at ? { ...b, ...row } : b)) });
  const flip = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs.filter(y => y !== x) : [...xs, x]);
  /** Between rows that depend on the card alone, a card belongs to one row at most. */
  const alone = (b: Row) => b.look && !b.when.length;
  const toggleRole = (at: number, r: RoleId) => commit({
    ...draft,
    branches: draft.branches.map((b, i) => (i === at ? { ...b, roles: flip(b.roles, r) } : alone(b) && alone(draft.branches[at]) ? { ...b, roles: b.roles.filter(x => x !== r) } : b)),
  });
  const addRow = (row: Partial<Row>) => { commit({ ...draft, branches: [...draft.branches, { look: false, roles: [], when: [], ...row }] }); setFocus(draft.branches.length); setAsking(false); };
  const addBranch = (roles: RoleId[]) => addRow({ look: true, roles });
  const setCond = (at: number, k: number, c: Cond | null) => {
    const b = draft.branches[at], when = c ? b.when.map((x, i) => (i === k ? c : x)) : b.when.filter((_, i) => i !== k);
    if (!b.look && !when.length) removeBranch(at); else setRow(at, { when });
  };
  /** What a new condition on a variable starts as. */
  /** A new condition starts at the likeliest case that this table leaves open. */
  const freshCards = (x: NightVar): Cond => (range(x).min === 0 ? { var: x.id, some: true } : range(x).max > 1 ? { var: x.id, min: 2 } : { var: x.id, has: { k: "p", i: mine.seat === 0 ? 1 : 0 } });
  const freshCond = (x: NightVar): Cond => (x.type === "cards" ? freshCards(x) : x.type === "roles" ? { var: x.id, roles: [] } : x.type === "teams" ? { var: x.id, teams: [] } : x.type === "flag" ? { var: x.id, is: true } : { var: x.id, min: 1 });
  const removeBranch = (at: number) => { commit({ ...draft, branches: draft.branches.filter((_, i) => i !== at) }); setFocus("else"); };

  const targets = useMemo(() => legalTargets(step, mine.seat, shape), [step, mine.seat, shape]);
  const aims = useMemo<VarRef[]>(() => {
    // The player's own earlier pick is worth naming only when it is not already plain which card that is.
    const settled = (id: string) => { const p = plan[id.slice(0, id.lastIndexOf("."))] as StepPlan | undefined; return !p || (!p.branches.length && p.otherwise?.kind === "pick" && !p.otherwise.random && !p.otherwise.targets.some(isVar)); };
    const barred = (x: NightVar) => step.id === "lure" && x.tag === "phoenix" && v.settings.rules.lureSparesPhoenix;
    const found = targetVars(step, mine.seat, shape, vars).filter(x => !(x.picked && settled(x.id)) && !barred(x)), seats = found.filter(x => x.tag);
    return found.flatMap(x => [{ var: x.id }, ...(x.swapped ? seats.map(y => ({ var: x.id, except: y.id })) : [])]);
  }, [step, mine.seat, shape, vars, plan, v.settings.rules]);
  const roleVars = step.names ? vars.filter(x => x.type === "roles") : [];
  const taken = new Set(draft.branches.flatMap(b => (alone(b) ? b.roles : [])));
  const rest = outcomes.filter(r => !taken.has(r));
  const open = uncovered(toPlan(draft), outcomes);
  const teams = TEAMS.filter(t => rest.some(r => ROLE[r]?.team === t) && !outcomes.every(r => ROLE[r]?.team === t));

  // The focused row's targets are also clickable on the table.
  const focusedPicks = picksAt(focus);
  const focusedJson = JSON.stringify(focusedPicks);
  useEffect(() => {
    if (!publish || !step.pick) return;
    const at = focus;
    const left = count - focusedPicks.length;
    const pools = step.pick.pools;
    const what = pools.includes("center") && pools.some(p => p !== "center") ? "a card (player or centre)" : pools.includes("center") ? "a centre card" : "a player";
    const rowName = at === "else" ? (canRule && draft.branches.length ? "Otherwise" : "") : draft.branches[at]?.look && !draft.branches[at].when.length ? `If I see ${draft.branches[at].roles.map(roleName).join(", ") || "…"}` : `Condition ${at + 1}`;
    const prefix = `${as ? `As the ${roleName(as)}: ` : ""}${rowName ? `${rowName}: ` : ""}`;
    const needsName = step.names && !roleAt(at);
    setPicker({
      legal: targets,
      chosen: focusedPicks.filter((t): t is Slot => !isVar(t)),
      ordered: count > 1,
      done: left === 0 && !needsName,
      hint: (left === 0 ? (needsName ? `${prefix}now name a role in your panel.` : `${prefix}queued. Click another to change it.`)
        : `${prefix}${count > 1 ? (left < count ? `pick ${left} more, in order` : `click ${count} cards in order`) : `click ${what}`} here or in your panel.`).replace(/^./, c => c.toUpperCase()),
      onPick: (s: Slot) => pickTarget(at, s),
    });
    return () => setPicker(null);
  }, [publish, focus, focusedJson, JSON.stringify(draft), JSON.stringify(partialRole), step.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // "At random" may leave out what the player will know by then: each list on its own where there are several, else their group.
  const lists = targetVars(step, mine.seat, shape, vars).filter(x => x.tag);
  const avoidable: { id: string; label: string }[] = [
    ...(lists.length > 1 ? lists.map(x => ({ id: x.id, label: x.label })) : lists.length ? [{ id: "known", label: lists[0].label }] : []),
    ...(src ? [{ id: "seen", label: "Cards I looked at" }] : []),
  ];
  const picker = (at: Focus) => <DecisionPicker v={v} step={step} seat={mine.seat} targets={targets} count={count} value={decisionAt(at)} picks={picksAt(at)} named={roleAt(at)} names={names} avoidable={avoidable} canRandom={!!step.pick && !live} role={role.id} icon={x => (range(x).max > 0 && x.tag ? TAG_ART[x.tag] : undefined)} vars={vars} several={x => range(x).max > 1} aims={aims} roleVars={roleVars}
    onTarget={s => pickTarget(at, s)} onName={r => nameRole(at, r)} onChoose={d => { setFocus(at); choose(at, d); }} />;

  /** The list a row aims at, where what happens if it holds none, or several, is still open. */
  const aimed = (at: Focus) => { const d = decisionAt(at); return (d?.kind === "pick" ? d.targets : []).flatMap((t, n) => { const x = isVar(t) ? vars.find(y => y.id === t.var) : undefined; return isVar(t) && x ? [{ t, n, x }] : []; }).filter((a, i, all) => all.findIndex(b => b.x.id === a.x.id) === i); };
  const covers = (x: NightVar) => draft.branches.some(b => b.when.length === 1 && !b.look && b.when.some(c => c.var === x.id && (("some" in c && !c.some) || ("max" in c && c.max === 0))));
  /** One quiet line per open case, shown only once a list is aimed at and only if the deck allows the case. */
  const cases = (at: Focus) => aimed(at).flatMap(({ t, x }) => {
    const r = range(x), d = decisionAt(at) as Extract<Decision, { kind: "pick" }>, uses = d.targets.filter(y => isVar(y) && y.var === x.id).length;
    const set = (nearest: boolean) => commit(setAt(draft, at, { ...d, targets: d.targets.map(y => (isVar(y) && y.var === x.id ? { var: y.var, ...(y.except ? { except: y.except } : {}), ...(nearest ? { nearest: true as const } : {}) } : y)) }));
    return [
      ...(at === "else" && r.min === 0 && !x.picked && !covers(x) ? [<p key={`${x.id}-none`} className="case-note">If there is none: <b>at random</b> <button type="button" className="link-btn" onClick={() => addRow({ when: [{ var: x.id, some: false }] })}>choose instead</button></p>] : []),
      ...(r.max > uses ? [<p key={`${x.id}-many`} className="case-note">If there are {uses > 1 ? "more" : "several"}: <b>{t.nearest ? "nearest clockwise from me" : "one at random"}</b> <button type="button" className="link-btn" onClick={() => set(!t.nearest)}>{t.nearest ? "at random" : "nearest to me"}</button>{at === "else" && !draft.branches.some(b => b.when.some(c => c.var === x.id && "min" in c)) && <> <button type="button" className="link-btn" onClick={() => addRow({ when: [{ var: x.id, min: uses + 1 }] })}>something else</button></>}</p>] : []),
    ];
  });
  /** A finished rule that is not being worked on, as one line; a click opens it. */
  const folded = (at: Focus, when: string) => (
    <button key={String(at)} type="button" className={`rule rule-fold${at === "else" ? " rule-else" : ""}`} onClick={() => setFocus(at)} title="Change this rule.">
      <span className="rule-if">{when}</span> <span>{decisionLabel(decisionAt(at)!, step, v, mine.seat, role.id)}</span>
    </button>
  );
  const rowLabel = (b: Row) => `If ${[...(b.look ? [`I see ${b.roles.map(roleName).join(" / ")}`] : []), ...b.when.map(c => condLabel(c, v, mine.seat, role.id))].join(", and ")}:`;
  const foldElse = canRule && draft.branches.length > 0 && focus !== "else" && !!draft.otherwise;
  /** What the quiet button that unfolds the conditions says. */
  const ask = draft.branches.length ? "Add another case" : canBranch ? "Depends on what I see" : "Depends on what I learn";

  return (
    <div className={`editor${live ? " is-live" : ""}`}>
      {seen && (
        <div className="seen">
          <span className="result-cards">{seen.map((r, j) => <Card key={j} role={r} size={54} reveal flipDelay={150} />)}</span>
          <p>You saw <b>{seen.map(roleName).join(", ")}</b>. Your rule for this is below.</p>
        </div>
      )}
      {canRule && draft.branches.map((b, i) => {
        const more = condVars.filter(x => !b.when.some(c => c.var === x.id));
        if (focus !== i && rowReady(b) && b.decision) return folded(i, rowLabel(b));
        return (
          <div key={i} className={`rule${focus === i ? " is-focus" : ""}`} onClickCapture={() => setFocus(i)}>
            <div className="rule-head">
              <span className="rule-if">{b.look ? "If I see" : "If"}</span>
              <span className="rule-sum">{b.look ? (b.roles.length ? `${b.roles.length} card${b.roles.length > 1 ? "s" : ""}` : "no cards yet") : ""}</span>
              <button type="button" className="icon-btn" onClick={() => removeBranch(i)} title={b.look && !b.when.length ? "Remove this condition. Its cards go back to Otherwise." : "Remove this rule."} aria-label="Remove this condition"><IconX size={14} /></button>
            </div>
            {b.look && <RoleChips label="Cards this condition covers" outcomes={outcomes} on={r => b.roles.includes(r)} elsewhere={r => alone(b) && !b.roles.includes(r) && taken.has(r)} onToggle={r => toggleRole(i, r)} />}
            {b.when.map((c, k) => {
              const x = condVars.find(y => y.id === c.var) ?? vars.find(y => y.id === c.var);
              return (
                <div key={c.var} className="cond">
                  <div className="cond-head">{(b.look || k > 0) && <span className="rule-if">and</span>}<b>{varLabel(c.var, role.id)}</b>
                    {(b.look || b.when.length > 1) && <button type="button" className="icon-btn" onClick={() => setCond(i, k, null)} title="Remove this part of the condition." aria-label={`Remove the condition on ${varLabel(c.var, role.id)}`}><IconX size={14} /></button>}
                  </div>
                  {x && <CondEditor v={v} seat={mine.seat} role={role.id} x={x} range={range(x)} others={vars.filter(y => y.type === "cards" && y.id !== x.id && !y.picked && (x.swapped || y.swapped))} cond={c} outcomes={outcomes} shape={shape} onChange={next => setCond(i, k, next)} />}
                </div>
              );
            })}
            {rowReady(b) && joining !== i && (more.length > 0 || (canBranch && !b.look)) && <button type="button" className="link-btn" onClick={() => setJoining(i)}>and…</button>}
            {joining === i && (
              <div className="add-cond">
                <span className="add-cond-label"><IconPlus size={14} /> and</span>
                {canBranch && !b.look && <button type="button" className="chip chip-add" onClick={() => { setRow(i, { look: true }); setJoining(null); }}>The card I see…</button>}
                {more.map(x => <button key={x.id} type="button" className="chip chip-add" onClick={() => { setRow(i, { when: [...b.when, freshCond(x)] }); setJoining(null); }}>{x.label}…</button>)}
              </div>
            )}
            {rowReady(b) ? <><div className="rule-then">then</div>{picker(i)}{cases(i)}</> : <p className="step-note">Tick at least one {b.when.some(c => "teams" in c && !c.teams.length) ? "team" : "card"}.</p>}
          </div>
        );
      })}
      {foldElse ? folded("else", "Otherwise:") : <div className={`rule rule-else${focus === "else" ? " is-focus" : ""}${canRule && draft.branches.length ? "" : " is-plain"}`} onClickCapture={() => setFocus("else")}>
        {canRule && draft.branches.length > 0 && (
          <div className="rule-head"><span className="rule-if">Otherwise</span><span className="rule-sum">{!draft.branches.some(alone) ? "" : rest.length ? rest.map(roleName).join(", ") : "nothing left"}</span></div>
        )}
        {picker("else")}
        {cases("else")}
      </div>}
      {canRule && !asking && <button type="button" className="link-btn ask" onClick={() => setAsking(true)}><IconPlus size={13} /> {ask}</button>}
      {asking && condVars.length > 0 && (
        <div className="add-cond">
          <span className="add-cond-label"><IconPlus size={14} /> If</span>
          {condVars.map(x => <button key={x.id} type="button" className="chip chip-add" onClick={() => addRow({ when: [freshCond(x)] })} title="Adds a condition on what you will have learned by then.">{x.label}…</button>)}
        </div>
      )}
      {asking && canBranch && (
        <div className="add-cond">
          <span className="add-cond-label"><IconPlus size={14} /> If I see</span>
          {teams.map(t => (
            <button key={t} type="button" className={`chip chip-add team-${t}`} onClick={() => addBranch(rest.filter(r => ROLE[r]?.team === t))} title={`Adds a condition for ${rest.filter(r => ROLE[r]?.team === t).map(roleName).join(", ")}. You can untick cards afterwards.`}>
              <span className="team-pip" />{TEAM_NAME[t].replace(/ \(.*\)$/, "")}
            </button>
          ))}
          <button type="button" className="chip chip-add" onClick={() => addBranch([])} title="Start an empty condition and tick the cards yourself.">Choose cards…</button>
        </div>
      )}
      {(live || draft.branches.length > 0) && <p key={flash} className={`coverage${open.length ? "" : " is-full"}${flash ? " is-flash" : ""}`} aria-live="polite">
        {!open.length ? <><IconCheck size={14} strokeWidth={2.4} /> {live ? "Chosen." : "A rule for every outcome."}</>
          : canRule && toPlan(draft).branches.length > 0 && open.length === outcomes.length ? "No rule for any other case: that is decided at random."
          : canBranch && open.length < outcomes.length ? `No rule if you see ${open.map(roleName).join(", ")}: that case is decided at random.`
          : live ? "Choose now: it happens at once and cannot be changed. Left alone, a card is copied at random when planning ends." : "No rule yet: this step would be decided at random."}
      </p>}
    </div>
  );
}

/** The card that stands for a list of seats, on its tile. */
const TAG_ART: Record<string, RoleId> = { phoenix: "phoenix", kindler: "kindler", pack: "werewolf", wolf: "werewolf", yoke: "yokemate" };

/** Role chips by team, each ticked or not. */
function RoleChips({ label, outcomes, on, elsewhere, onToggle }: { label: string; outcomes: RoleId[]; on(r: RoleId): boolean; elsewhere?(r: RoleId): boolean; onToggle(r: RoleId): void }) {
  return (
    <div className="role-chips" role="group" aria-label={label}>
      {TEAMS.map(t => outcomes.filter(r => ROLE[r]?.team === t)).filter(g => g.length).map((g, gi) => (
        <span key={gi} className="role-chip-group">
          {g.map(r => {
            const is = on(r), away = !is && !!elsewhere?.(r);
            return (
              <button key={r} type="button" className={`role-chip team-${ROLE[r].team}${is ? " is-on" : ""}${away ? " is-elsewhere" : ""}`} aria-pressed={is} onClick={() => onToggle(r)}>
                <RoleIcon role={r} />{roleName(r)}{is && <IconCheck size={12} strokeWidth={2.6} />}{away && <span className="sr-only"> (in another condition: moves here)</span>}
              </button>
            );
          })}
        </span>
      ))}
    </div>
  );
}

/** A condition on one variable, by its type: cards (any, none, this player, one of another list), roles, teams, yes or no, a number. */
function CondEditor({ v, seat, role, x, range, others, cond, outcomes, shape, onChange }: {
  v: View; seat: number; role: RoleId; x: NightVar; range: { min: number; max: number }; others: NightVar[]; cond: Cond; outcomes: RoleId[]; shape: Shape; onChange(c: Cond): void;
}) {
  const [who, setWho] = useState("has" in cond);
  if (x.type === "roles") {
    const roles = "roles" in cond ? cond.roles : [];
    return <RoleChips label={x.label} outcomes={outcomes} on={r => roles.includes(r)} onToggle={r => onChange({ var: x.id, roles: roles.includes(r) ? roles.filter(y => y !== r) : [...roles, r] })} />;
  }
  const chips: { label: string; cond: Cond; on?: boolean }[] =
    x.type === "cards" ? [
      ...(range.min === 0 ? [{ label: "None", cond: { var: x.id, some: false } }, { label: range.max > 1 ? "At least one" : "There is one", cond: { var: x.id, some: true } }] : []),
      ...(range.max > 1 ? [{ label: "Two or more", cond: { var: x.id, min: 2 } }] : []),
      ...(!who ? [] : legalTargets({ id: "", title: "", effects: [], pick: { pools: x.pools ?? [], count: 1 } }, seat, shape).map(s => ({ label: slotLabel(s, v, seat), cond: { var: x.id, has: s } }))),
      ...others.map(o => ({ label: `Includes ${varLabel(o.id, role).replace(/^./, c => c.toLowerCase())}`, cond: { var: x.id, has: { var: o.id } } })),
    ]
    : x.type === "teams" ? TEAMS.map(t => {
      const teams = "teams" in cond ? cond.teams : [];
      return { label: TEAM_NAME[t].replace(/ \(.*\)$/, ""), on: teams.includes(t), cond: { var: x.id, teams: teams.includes(t) ? teams.filter(y => y !== t) : [...teams, t] } };
    })
    : x.type === "flag" ? [{ label: "Yes", cond: { var: x.id, is: true } }, { label: "No", cond: { var: x.id, is: false } }]
    : [{ label: "None", cond: { var: x.id, max: 0 } }, ...[1, 2, 3].map(n => ({ label: `${n} or more`, cond: { var: x.id, min: n } }))];
  return (
    <div className="choices" role="group" aria-label={x.label}>
      {chips.map(c => {
        const on = c.on ?? JSON.stringify(c.cond) === JSON.stringify(cond);
        return <button key={c.label} type="button" className={`chip${on ? " is-on" : ""}`} aria-pressed={on} onClick={() => onChange(c.cond)}>{c.label}</button>;
      })}
      {x.type === "cards" && !who && <button type="button" className="link-btn" onClick={() => setWho(true)}>a particular {x.pools?.includes("center") ? "card" : "player"}…</button>}
    </div>
  );
}

/** One decision: the targets as small tiles (picked in order when there are several), a role to name, plus Skip or Do it. */
function DecisionPicker({ v, step, seat, targets, count, value, picks, named, names, avoidable, canRandom, role, vars, icon, several, aims, roleVars, onTarget, onName, onChoose }: {
  v: View; step: StepDef; seat: number; targets: Slot[]; count: number; value: Decision | undefined; picks: Target[]; named: RoleId | VarRef | undefined; names: RoleId[]; avoidable: { id: string; label: string }[]; canRandom: boolean;
  /** The role whose step it is, and what it will have learned that can be a target or a role to name. */
  role: RoleId; vars: NightVar[]; icon(x: NightVar): RoleId | undefined; several(x: NightVar): boolean; aims: VarRef[]; roleVars: NightVar[];
  onTarget(s: Target): void; onName(r: RoleId | VarRef): void; onChoose(d: Decision): void;
}) {
  const rotate = step.effects.some(e => e.kind === "rotate");
  const label = (s: Target) => targetLabel(s, v, seat, role);
  const canSkip = step.optional;
  const name = (r: RoleId | VarRef) => { if (drawn) { setDrawn(false); onChoose({ kind: "pick", targets: [], random: { avoid: [] }, role: r }); } else onName(r); };
  /** "At random" was chosen and the role to name with it is still to come. */
  const [drawn, setDrawn] = useState(false);
  const random: RandomPick | undefined = value?.kind === "pick" ? value.random : drawn ? { avoid: [] } : undefined;
  /** The role to name comes up once there is a card to name it for. */
  const naming = step.names && (!step.pick || picks.length > 0 || !!random || !!named);
  return (
    <div className="decision">
      {step.pick && (
        <div className="targets" role="group" aria-label={count > 1 ? `Choose ${count} in order` : "Choose one"}>
          {aims.map(t => {
            const x = vars.find(y => y.id === t.var)!, art = icon(x);
            const at = picks.flatMap((p, k) => (isVar(p) && p.var === t.var && p.except === t.except ? [k + 1] : [])), on = at.length > 0;
            const text = several(x) ? label(t).replace(/^The (?=Phoenix)/, "A ") : label(t);
            return (
              <button key={`${t.var}-${t.except ?? ""}`} type="button" className={`target is-learned${x.pools?.every(p => p === "center") ? " is-centre" : ""}${on ? " is-on" : ""}`} aria-pressed={on} onClick={() => { setDrawn(false); onTarget(t); }}>
                <span className="target-face">{art ? <RoleIcon role={art} /> : x.pools?.every(p => p === "center") ? <CardBack /> : <IconEye size={18} />}</span>
                <span className="target-name">{text}</span>
                {on && <span className="target-order">{count > 1 ? at.join("+") : <IconCheck size={11} strokeWidth={3} />}</span>}
              </button>
            );
          })}
          {targets.map(s => {
            const k = picks.findIndex(t => sameTarget(t, s));
            const on = k >= 0;
            const p = s.k === "p" ? v.players[s.i] : null;
            return (
              <button key={`${s.k}${s.i}`} type="button" className={`target${on ? " is-on" : ""}${s.k === "c" ? " is-centre" : ""}`} aria-pressed={on} onClick={() => { setDrawn(false); onTarget(s); }}
                title={on && count > 1 ? `Picked ${k + 1} of ${count}. Click to unpick.` : `${label(s)}`}>
                <span className="target-face">{s.k === "c" ? <CardBack /> : <Avatar name={p?.name ?? "?"} bot={p?.bot} size="sm" />}</span>
                <span className="target-name">{label(s)}</span>
                {on && <span className="target-order">{count > 1 ? k + 1 : <IconCheck size={11} strokeWidth={3} />}</span>}
              </button>
            );
          })}
        </div>
      )}
      {((!step.pick && !step.names) || canSkip || canRandom) && (
        <div className="choices">
          {!step.pick && !step.names && <button type="button" className={`chip chip-do${value?.kind === "do" ? " is-on" : ""}`} aria-pressed={value?.kind === "do"} onClick={() => onChoose({ kind: "do" })}>{step.doLabel ?? "Do it"}</button>}
          {canSkip && <button type="button" className={`chip chip-skip${value?.kind === "skip" ? " is-on" : ""}`} aria-pressed={value?.kind === "skip"} onClick={() => onChoose({ kind: "skip" })}>{step.skipLabel ?? "Skip"}</button>}
          {canRandom && <button type="button" className={`chip chip-rule${random ? " is-on" : ""}`} aria-pressed={!!random} title="Drawn when your action plays, among the targets allowed." onClick={() => (step.names && !named ? setDrawn(true) : onChoose({ kind: "pick", targets: [], random: random ?? { avoid: [] }, ...(step.names ? { role: named } : {}) }))}>At random</button>}
        </div>
      )}
      {random && !drawn && avoidable.length > 0 && (
        <div className="add-cond">
          <span className="add-cond-label">but not</span>
          {avoidable.map(a => {
            const on = random.avoid.includes(a.id) || (a.id !== "seen" && random.avoid.includes("known"));
            const now = random.avoid.flatMap(y => (y === "known" && a.id !== "known" ? avoidable.filter(z => z.id !== "seen").map(z => z.id) : [y]));
            return <button key={a.id} type="button" className={`chip chip-add${on ? " is-on" : ""}`} aria-pressed={on} onClick={() => onChoose({ kind: "pick", targets: [], random: { avoid: on ? now.filter(y => y !== a.id) : [...now, a.id] }, ...(step.names ? { role: named } : {}) })}>{a.label}</button>;
          })}
        </div>
      )}
      {naming && (
        <div className="name-pick">
          <span className="rule-then">{step.pick ? "and name" : "name"} a role</span>
          <div className="role-chip-group" role="group" aria-label="Name a role">
            {names.map(r => (
              <button key={r} type="button" className={`role-chip team-${ROLE[r].team}${named === r ? " is-on" : ""}`} aria-pressed={named === r} onClick={() => name(r)}>
                <RoleIcon role={r} />{roleName(r)}{named === r && <IconCheck size={12} strokeWidth={2.6} />}
              </button>
            ))}
            {roleVars.map(x => {
              const on = isVar(named) && named.var === x.id;
              return <button key={x.id} type="button" className={`chip chip-var${on ? " is-on" : ""}`} aria-pressed={on} title="What you will have learned by then; one of them at random if there are several." onClick={() => name({ var: x.id })}>{oneLabel({ var: x.id }, role)}</button>;
            })}
            {!names.length && <span className="step-note">There is no role you can name.</span>}
          </div>
        </div>
      )}
      {count > 1 && (
        <p className="sequence" aria-live="polite">
          {random ? "Drawn at random." : picks.length === 0 ? `Pick ${count} cards in order.` : picks.length < count ? <>{picks.map(label).join(" → ")} <span className="quiet">· {count - picks.length} more</span></>
            : rotate ? <>{picks.map(label).join(" → ")} → <span className="quiet">back to</span> {label(picks[0])}<span className="quiet small"> (each card moves to the next place)</span></>
            : <>{picks.map(label).join(" and ")}</>}
        </p>
      )}
      {step.pick && step.names && (picks.length === count || drawn) && !named && <p className="step-note warn-text">Name a role to finish this choice.</p>}
    </div>
  );
}
