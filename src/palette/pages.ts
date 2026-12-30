/**
 * How the palette collects a command's arguments: nested pages (pick one from a list, fill one field, read a text).
 * A command with no entry here and no parameters runs on Enter. The registry says WHAT can be done; this file only
 * says how a person at a keyboard supplies the arguments.
 */
import { availability, COMMAND, SCOPE_ORDER, TIMERS, type AccountScope, type CommandId } from "../../shared/commands";
import { isAuto, legalTargets, targetVars, type Decision } from "../../shared/engine";
import { isVar, varsFor, type Target } from "../../shared/nightVars";
import { foundByOnu, onuOf } from "../../shared/onu";
import { CENTER_MAX, CENTER_MIN, legalRoles, pickCount, ROLE, ROLES, roleName, sameSlot, TEAM_NAME, type RoleDef, type RoleId, type Shape, type StepDef } from "../../shared/roles";
import { describeRules, RULE_DEF, type RuleId } from "../../shared/settings";
import { requiredCards } from "../../shared/mustDeal";
import { rosterOf } from "../../shared/roster";
import { describeOrder, moveInOrder, nightOrderProblem } from "../../shared/nightOrder";
import { isCopier } from "../app/teams";
import { decisionLabel, slotLabel, targetLabel } from "../../shared/text";
import type { FreshKey, PresetList, View } from "../app/store";
import { PRESET_LIMITS, type PresetSummary } from "../../shared/presets";
import { fullLibrary, hiddenCount, offered } from "../app/library";
import { tokenChoices, tokenKey, tokenName, tokenRole, tokenSlot } from "../../shared/suspicions";

export interface PickOption {
  id: string; label: string; detail?: string; unavailable?: string;
  /** The role this option stands for: its row shows the role's icon (and so its full-card preview). */
  role?: RoleId;
  /** Ask for a second Enter first, saying this. */
  confirm?: string;
  /** Listed only for a query this accepts (a card outside the shown library, asked for by its familiar name). */
  onlyFor?(query: string): boolean;
}
export type Page =
  | { kind: "pick"; title: string; options: PickOption[]; empty?: string; onPick(id: string): Page | void | Promise<Page | void> }
  | { kind: "field"; title: string; label: string; placeholder?: string; initial?: string; validate?(value: string): string | null; onSubmit(value: string): Page | void | Promise<Page | void> }
  | { kind: "info"; title: string; lines: string[] };

export interface PageEnv {
  view: View | null | undefined;
  /** The viewer's presets and the built-in ones. */
  presets: PresetList | null;
  exec(id: CommandId, args?: Record<string, unknown>): Promise<unknown>;
  /** Show a key just made, once, in the Connect dialog. */
  showKey(fresh: FreshKey): void;
}

const shapeOf = (v: View): Shape => ({ players: v.players.length, center: v.settings.centerCount, deck: v.settings.deck });
/** Other seated players, as options. */
const seatOptions = (v: View | null | undefined, extra?: (seat: number) => string | undefined) =>
  (v?.players ?? []).filter(p => !p.me).map(p => ({ id: String(p.seat), label: `${p.name} (seat ${p.seat})`, detail: extra?.(p.seat) ?? (p.bot ? "Practice bot" : undefined) }));

/** The single-target decisions of a step (and Skip / Do it). Steps with several targets are picked one page per target. */
function decisions(step: StepDef, seat: number, shape: Shape): Decision[] {
  const out: Decision[] = step.pick && pickCount(step, shape) === 1 ? legalTargets(step, seat, shape).map(t => ({ kind: "pick" as const, targets: [t] })) : step.pick ? [] : [{ kind: "do" }];
  if (step.optional) out.push({ kind: "skip" });
  return out;
}

/** Pick a role: the primary set and the deck's cards first (as in the deck builder), the extended library behind one more row. */
const rolePick = (cmd: "setup.addRole" | "setup.removeRole", env: PageEnv, all = fullLibrary()): Page => {
  const deck = env.view?.settings.deck ?? [];
  const listed = (r: RoleDef) => offered(r, deck, all);
  const roles = ROLES.filter(r => listed(r) || onuOf(r.id)).sort((a, b) => Number(a.library === "extended") - Number(b.library === "extended"));
  const more = all ? 0 : hiddenCount(deck);
  return {
    kind: "pick", title: COMMAND[cmd].title,
    options: [
      ...roles.map(r => {
        const can = env.view ? availability(COMMAND[cmd], env.view.context, { role: r.id }) : { ok: true as const };
        const count = deck.filter(x => x === r.id).length;
        return { id: r.id, role: r.id, label: r.name, detail: `${TEAM_NAME[r.team]}${r.library === "extended" ? " · extended library" : ""} · ${count} in the deck${onuOf(r.id) ? ` · One Night: ${onuOf(r.id)!.name}` : ""}`, unavailable: can.ok ? undefined : can.reason, ...(listed(r) ? {} : { onlyFor: (q: string) => foundByOnu(r.id, q) }) };
      }),
      ...(more ? [{ id: MORE, label: `Show full library (${more} more)`, detail: "Every other card: playable, outside the lean primary set" }] : []),
    ],
    onPick: async role => { if (role === MORE) return rolePick(cmd, env, true); await env.exec(cmd, { role }); },
  };
};
const MORE = "__library";

const message = (id: "chat.send" | "chat.sendSigned", env: PageEnv, confirm?: string): Page => ({
  kind: "field", title: COMMAND[id].title, label: "Message", placeholder: "Up to 600 characters",
  validate: t => (!t.trim() ? "Write something first." : t.trim().length > 600 ? "600 characters at most." : null),
  onSubmit: async (t): Promise<Page | void> => {
    if (confirm) return { kind: "pick", title: "Post it?", options: [{ id: "post", label: `Post: “${t.trim().slice(0, 60)}${t.trim().length > 60 ? "…" : ""}”`, detail: confirm, confirm: "Press ↵ again to post it. You can only do this once." }], onPick: async () => { await env.exec(id, { text: t.trim() }); } };
    await env.exec(id, { text: t.trim() });
  },
});

// ── presets ──
const presetDetail = (kind: string, s: PresetSummary) => `${kind} · ${s.cards} cards${s.players !== null && s.players > 0 ? ` for ${s.players} players` : ""}${s.rulesChanged ? ` · ${s.rulesChanged} rules changed` : ""}${s.nightOrder ? " · custom night order" : ""}`;
const presetOptions = (env: PageEnv, which: "all" | "mine", confirm?: (name: string) => string): PickOption[] => [
  ...(which === "all" ? (env.presets?.builtIn ?? []).map(b => ({ id: b.id, label: b.recommended ? `Recommended: ${b.name}` : b.name, detail: presetDetail(b.recommended ? "Built in, for this table" : `Built in, for ${b.forPlayers} players`, b.summary) })) : []),
  ...(env.presets?.mine ?? []).map(p => ({ id: p.id, label: p.name, detail: presetDetail("Mine", p.summary), ...(confirm ? { confirm: confirm(p.name) } : {}) })),
];
const presetNameField = (title: string, initial: string, onSubmit: (name: string) => Page | void | Promise<Page | void>): Page => ({
  kind: "field", title, label: "Preset name", initial, placeholder: `Up to ${PRESET_LIMITS.name} characters`,
  validate: v => (!v.trim() ? "Give it a name." : v.trim().length > PRESET_LIMITS.name ? `${PRESET_LIMITS.name} characters at most.` : null),
  onSubmit: v => onSubmit(v.replace(/\s+/g, " ").trim()),
});
const NO_PRESETS = "You have no presets yet: save this setup first.";

export const PAGES: Partial<Record<CommandId, (env: PageEnv) => Page>> = {
  "preset.load": env => ({
    kind: "pick", title: "Load a preset", options: presetOptions(env, "all"),
    onPick: async (preset): Promise<Page | void> => {
      const r = (await env.exec("preset.load", { preset })) as { loaded: string; dropped: string[]; notes: string[]; deckProblem: string | null };
      if (r.dropped.length || r.notes.length) return { kind: "info", title: `Loaded “${r.loaded}”`, lines: [...(r.dropped.length ? ["Left out:", ...r.dropped.map(d => `• ${d}`)] : []), ...r.notes, ...(r.deckProblem ? [r.deckProblem] : [])] };
    },
  }),
  "preset.save": env => presetNameField("Save this setup as a preset", env.view?.preset?.mine ? env.view.preset.name : "", async (name): Promise<Page | void> => {
    const existing = env.presets?.mine.find(p => p.name.toLowerCase() === name.toLowerCase());
    if (!existing) { await env.exec("preset.save", { name }); return; }
    return { kind: "pick", title: "Save over it?", options: [{ id: "over", label: `Save over “${existing.name}”`, detail: "Replaces that preset with this table's setup", confirm: `Press ↵ again to replace “${existing.name}”.` }], onPick: async () => { await env.exec("preset.save", { name, replace: existing.id }); } };
  }),
  "preset.rename": env => ({
    kind: "pick", title: "Rename a preset", empty: NO_PRESETS, options: presetOptions(env, "mine"),
    onPick: preset => presetNameField("New name", env.presets?.mine.find(p => p.id === preset)?.name ?? "", async name => { await env.exec("preset.rename", { preset, name }); }),
  }),
  "preset.duplicate": env => ({ kind: "pick", title: "Duplicate a preset", options: presetOptions(env, "all"), onPick: async preset => { await env.exec("preset.duplicate", { preset }); } }),
  "preset.delete": env => ({ kind: "pick", title: "Delete a preset", empty: NO_PRESETS, options: presetOptions(env, "mine", n => `Press ↵ again to delete “${n}” for good.`), onPick: async preset => { await env.exec("preset.delete", { preset }); } }),
  "preset.import": env => ({
    kind: "field", title: "Import a preset", label: "Code or JSON", placeholder: "Paste a preset's code (cwp.…) or its JSON",
    validate: v => (!v.trim() ? "Paste a preset's code or JSON." : v.length > PRESET_LIMITS.text ? "That is too long to be a preset." : null),
    onSubmit: async (text): Promise<Page> => { const r = (await env.exec("preset.import", { text: text.trim() })) as { name: string }; return { kind: "info", title: "Imported", lines: [`Added to your presets as “${r.name}”. Load it with “Load a preset”.`] }; },
  }),
  // Nobody is asked for a name: the server seats a person under their account's (convex/identity.ts `accountName`).
  "room.create": env => ({
    kind: "pick", title: "What kind of table?", options: [{ id: "plain", label: "An ordinary table", detail: "Random deals" }, { id: "playtest", label: "A play-test table", detail: "Shown to everyone: the host may fix the deal and sees every card" }],
    onPick: async k => { await env.exec("room.create", k === "playtest" ? { playtest: true } : {}); },
  }),
  "room.join": env => ({
    kind: "field", title: "Join a room", label: "Room code", placeholder: "Four letters, e.g. KQXT",
    validate: v => (/^[A-Za-z]{4}$/.test(v.trim()) ? null : "A room code is four letters."),
    onSubmit: async code => { await env.exec("room.join", { code: code.trim().toUpperCase() }); },
  }),
  "room.remove": env => ({
    kind: "pick", title: "Remove a player", empty: "Nobody else is here.",
    options: (env.view?.players ?? []).filter(p => !p.me).map(p => ({ id: p.id, label: p.name, detail: p.bot ? "Practice bot" : "Player", confirm: `Press ↵ again to remove ${p.name}.` })),
    onPick: async player => { await env.exec("room.remove", { player }); },
  }),
  "setup.addRole": env => rolePick("setup.addRole", env),
  "setup.removeRole": env => rolePick("setup.removeRole", env),
  "setup.setTimer": env => ({
    kind: "pick", title: "Set a timer",
    options: (Object.keys(TIMERS) as (keyof typeof TIMERS)[]).map(t => ({ id: t, label: TIMERS[t].label, detail: `Now ${env.view?.settings[`${t}Seconds`] ?? "?"} s` })),
    onPick: id => {
      const t = id as keyof typeof TIMERS;
      return {
        kind: "field", title: TIMERS[t].label, label: "Seconds", initial: String(env.view?.settings[`${t}Seconds`] ?? ""),
        validate: v => (/^\d+$/.test(v.trim()) && +v >= TIMERS[t].min && +v <= TIMERS[t].max ? null : `A whole number from ${TIMERS[t].min} to ${TIMERS[t].max}.`),
        onSubmit: async v => { await env.exec("setup.setTimer", { timer: t, seconds: Number(v) }); },
      };
    },
  }),
  "setup.setCenter": env => ({
    kind: "pick", title: "Centre cards",
    options: Array.from({ length: CENTER_MAX - CENTER_MIN + 1 }, (_, k) => CENTER_MIN + k).map(n => ({ id: String(n), label: `${n} cards in the centre`, detail: env.view?.settings.centerCount === n ? "Current" : `The deck will need ${(env.view?.players.length ?? 0) + n} cards` })),
    onPick: async n => { await env.exec("setup.setCenter", { count: Number(n) }); },
  }),
  "chat.send": env => message("chat.send", env),
  "chat.sendSigned": env => message("chat.sendSigned", env, "The game will mark it as sent by the player dealt Signet."),
  "chat.forgeSeal": env => ({
    kind: "pick", title: "Which seal to forge",
    options: (["signet", "notary"] as const).map(r => ({ id: r, role: r, label: `The ${roleName(r)}'s seal`, detail: r === "signet" ? "A free-text message" : "A report: at night, a player's card was a role", unavailable: env.view?.settings.deck.includes(r) ? undefined : `There is no ${roleName(r)} in this deck: its seal would give you away.` })),
    onPick: as => as === "signet"
      ? { kind: "field", title: "Forge the Signet's seal", label: "Message", placeholder: "Up to 600 characters", validate: t => (!t.trim() ? "Write something first." : null),
          onSubmit: t => ({ kind: "pick", title: "Post it?", options: [{ id: "post", label: `Post: “${t.trim().slice(0, 60)}”`, detail: "Identical to a real seal until the game ends.", confirm: "Press ↵ again to post it. You can only do this once." }], onPick: async () => { await env.exec("chat.forgeSeal", { as, text: t.trim() }); } }) }
      : { kind: "pick", title: "The first player the report names", options: seatOptions(env.view), onPick: seat => ({
          kind: "pick", title: "The second player", options: seatOptions(env.view).filter(o => o.id !== seat), onPick: seat2 => ({
            kind: "pick", title: "The role it says at least one of them had", options: [...new Set(env.view?.settings.deck ?? [])].map(r => ({ id: r, role: r, label: roleName(r), confirm: "Press ↵ again to post the forged report. You can only do this once." })),
            onPick: async card => { await env.exec("chat.forgeSeal", { as, seat: Number(seat), seat2: Number(seat2), card }); },
          }),
        }) },
  }),
  "setup.setRule": env => {
    const v = env.view!;
    return {
      kind: "pick", title: "Change a table rule",
      options: describeRules(v.settings.rules).map(r => ({ id: r.rule, label: r.title, detail: `Now ${typeof r.value === "boolean" ? (r.value ? "on" : "off") : String(r.value)}${r.isDefault ? "" : " (changed)"}: ${r.means}` })),
      onPick: id => {
        const def = RULE_DEF[id as RuleId];
        const set = async (value: unknown) => { await env.exec("setup.setRule", { rule: id, value }); };
        if (def.kind === "boolean") return { kind: "pick", title: def.title, options: [{ id: "on", label: "On", detail: def.on }, { id: "off", label: "Off", detail: def.off }], onPick: o => set(o === "on") };
        if (def.kind === "choice") return { kind: "pick", title: def.title, options: def.options.map(o => ({ id: o.value, label: o.value, detail: o.means })), onPick: o => set(o) };
        return { kind: "field", title: def.title, label: `${def.min} to ${def.max}`, initial: String(v.settings.rules[id as RuleId]), validate: x => (/^\d+$/.test(x.trim()) && +x >= def.min && +x <= def.max ? null : `A whole number from ${def.min} to ${def.max}.`), onSubmit: x => set(Number(x)) };
      },
    };
  },
  "setup.setMustDeal": env => {
    const v = env.view!, deck = v.settings.deck, now = requiredCards(deck, v.settings.mustDeal);
    const marked = (team: string) => now.find(r => r.team === team)?.roles ?? [];
    return {
      kind: "pick", title: "Require a team's cards to be dealt",
      options: rosterOf(deck).teams.map(t => ({ id: t.team, label: TEAM_NAME[t.team], detail: marked(t.team).length ? `At least one of: ${marked(t.team).map(roleName).join(", ")}` : "Nothing required" })),
      onPick: team => ({
        kind: "pick", title: "At least one of these must be dealt to a player",
        options: [
          ...rosterOf(deck).teams.find(t => t.team === team)!.entries.map(e => ({ id: e.role as string, role: e.role, label: roleName(e.role), detail: marked(team).includes(e.role) ? "Marked: pick to unmark" : "Not marked: pick to mark" })),
          ...(marked(team).length ? [{ id: "", label: "Require nothing of this team", detail: "Every card of it may lie in the centre" }] : []),
        ],
        onPick: async role => { await env.exec("setup.setMustDeal", { team, roles: !role ? [] : marked(team).includes(role) ? marked(team).filter(x => x !== role) : [...marked(team), role] }); },
      }),
    };
  },
  "setup.moveNightAction": env => {
    const v = env.view!, d = describeOrder(v.settings.deck, v.settings.nightOrder);
    return {
      kind: "pick", title: "Move a night action", empty: "No card in the deck acts at night.",
      options: d.turns.map(t => ({ id: t.action.id, label: `${t.position}. ${t.action.name}`, detail: `${t.performers.map(roleName).join(", ")} · ${t.action.description}${t.issues.length ? ` · Warning: ${t.issues[0].text}` : ""}` })),
      onPick: action => ({
        kind: "pick", title: `Move “${d.turns.find(t => t.action.id === action)!.action.name}” to…`,
        options: d.turns.map(t => {
          const problem = nightOrderProblem(v.settings.deck, moveInOrder(d.order, action, t.position));
          return { id: String(t.position), label: `Turn ${t.position}`, detail: t.action.id === action ? "Where it is now" : `Now: ${t.action.name}`, unavailable: problem ?? undefined };
        }),
        onPick: async position => { await env.exec("setup.moveNightAction", { action, position: Number(position) }); },
      }),
    };
  },
  "setup.setNightOrder": env => {
    const v = env.view!, d = describeOrder(v.settings.deck, v.settings.nightOrder);
    return {
      kind: "field", title: "Set the night order", label: "Action ids, first turn first", initial: d.order.join(" "), placeholder: d.default.join(" "),
      validate: x => nightOrderProblem(v.settings.deck, x.trim().split(/[\s,]+/).filter(Boolean)),
      onSubmit: async x => { await env.exec("setup.setNightOrder", { order: x.trim().split(/[\s,]+/).filter(Boolean) }); },
    };
  },
  "setup.fixDeal": env => {
    const num = (x: string) => (/^\d+$/.test(x.trim()) ? null : "A whole number.");
    return {
      kind: "pick", title: "Fix the next deal",
      options: [
        { id: "seed", label: "Repeat a deal from a seed", detail: "Seating and shuffle follow the seed" },
        { id: "scenario", label: "Replay a scenario: deal seed and night seed", detail: "Every random draw of the night and the count repeats too" },
        { id: "seats", label: "Fix the seating in joining order", detail: (env.view?.players ?? []).map(p => p.name).join(", ") },
        { id: "cards", label: "Choose who is dealt what…", detail: "In the lobby panel, under “Fix the next deal”" },
      ],
      onPick: (o): Page | Promise<void> => {
        if (o === "cards") return { kind: "info", title: "Choose who is dealt what", lines: ["Open the side panel in the lobby: “Fix the next deal” lets you set the seating and choose a card for every seat; the centre takes the rest of the deck."] };
        if (o === "seats") return env.exec("setup.fixDeal", { seats: (env.view?.players ?? []).map(p => p.id) }).then(() => undefined);
        return { kind: "field", title: "Deal seed", label: "Seed", validate: num, onSubmit: seed => (o === "seed" ? env.exec("setup.fixDeal", { seed: Number(seed) }).then(() => undefined)
          : { kind: "field", title: "Night seed", label: "Night seed", validate: num, onSubmit: async night => { await env.exec("setup.fixDeal", { seed: Number(seed), nightSeed: Number(night) }); } }) };
      },
    };
  },
  "chat.sendReport": env => {
    const mine = env.view?.game?.mine;
    const look = mine?.journal.find(e => e.ev.kind === "look" && e.ev.roles && e.ev.slots.length === 2);
    const roles = look?.ev.kind === "look" ? [...new Set(look.ev.roles ?? [])] : [];
    return { kind: "pick", title: "Which role the report names", empty: "You have no night look at two players to report.", options: roles.map(r => ({ id: r, role: r, label: roleName(r), detail: "One of the two roles you saw", confirm: "Press ↵ again to post the sealed report. You can only do this once." })), onPick: async card => { await env.exec("chat.sendReport", { card }); } };
  },
  "day.ready": env => {
    const ready = !!env.view?.context.ready;
    return { kind: "pick", title: "Ready to vote?", options: [{ id: "yes", label: "I am ready to vote", detail: ready ? "You are already ready" : "The vote opens when everyone is ready" }, { id: "no", label: "Not ready yet", detail: ready ? "Take it back" : "You are not marked ready" }], onPick: async o => { await env.exec("day.ready", { ready: o === "yes" }); } };
  },
  "day.cutLine": env => ({
    kind: "pick", title: "Cut a player off", options: seatOptions(env.view).map(o => ({ ...o, confirm: `Press ↵ again to cut ${o.label} off. You can only do this once.` })),
    onPick: async seat => { await env.exec("day.cutLine", { seat: Number(seat) }); },
  }),
  "day.compare": env => ({
    kind: "pick", title: "Compare: the first player", options: seatOptions(env.view),
    onPick: a => ({ kind: "pick", title: "Compare: the second player", options: seatOptions(env.view).filter(o => o.id !== a).map(o => ({ ...o, confirm: "Press ↵ again to ask. You can only do this once." })), onPick: async b => { await env.exec("day.compare", { a: Number(a), b: Number(b) }); } }),
  }),
  "day.queueSwap": env => ({
    kind: "pick", title: "Swap: the first player", options: seatOptions(env.view),
    onPick: a => ({ kind: "pick", title: "Swap: the second player", options: seatOptions(env.view).filter(o => o.id !== a), onPick: async b => { await env.exec("day.queueSwap", { a: Number(a), b: Number(b) }); } }),
  }),
  "connect.createKey": env => ({
    kind: "pick", title: "What may it do for your account?",
    options: [
      { id: "all", label: "Everything it may ask for", detail: "Ask you for grants to your tables, see and open tables, and use your presets" },
      { id: "grants", label: "Only ask for grants to tables", detail: "It can do nothing until you grant it a table" },
    ],
    onPick: which => ({
      kind: "field", title: "Name the key", label: "Label", initial: "My assistant", placeholder: "So you recognise it later",
      validate: t => (!t.trim() ? "Give it a name." : t.trim().length > 40 ? "40 characters at most." : null),
      onSubmit: async t => {
        const scopes: AccountScope[] = which === "all" ? [...SCOPE_ORDER] : ["grants:request"];
        const r = await env.exec("connect.createKey", { scopes, label: t.trim() }) as { key: string };
        env.showKey({ key: r.key, scopes, label: t.trim() });
      },
    }),
  }),
  "grant.revoke": env => ({
    kind: "pick", title: "Revoke an assistant's grant to this table", empty: "No assistant has a grant to this table.",
    options: (env.view?.connections ?? []).map(g => ({ id: g.id, label: g.label, detail: g.permissions.join(", "), confirm: `Press ↵ again to revoke ${g.label}'s grant.` })),
    onPick: async grant => { await env.exec("grant.revoke", { grant }); },
  }),
  "night.planStep": env => {
    const v = env.view!, mine = v.game!.mine!, shape = shapeOf(v);
    const ctx = v.context;
    /** Every step that can be decided now: your own, and a copier's plans per role it might become. */
    const entries: { role: RoleDef; step: StepDef; as?: RoleId }[] = (ROLE[mine.dealt].steps ?? []).filter(s => ctx.openSteps.includes(s.id)).map(step => ({ role: ROLE[mine.dealt], step }));
    if (isCopier(mine.dealt)) {
      for (const r of ctx.adoptOpen) for (const step of ROLE[r]?.steps ?? []) if (!isAuto(step) && (mine.adoptProgress?.step ?? 0) <= (ROLE[r].steps ?? []).indexOf(step)) entries.push({ role: ROLE[r], step, as: r });
    }
    const send = async (e: (typeof entries)[number], d: Decision) => { await env.exec("night.planStep", { step: e.step.id, plan: { branches: [], otherwise: d }, ...(e.as ? { as: e.as } : {}) }); };
    const title = (e: (typeof entries)[number]) => (e.as ? `As the ${roleName(e.as)}: ${e.step.title}` : e.step.title);
    /** Name a role, for a step that names one. */
    const naming = (e: (typeof entries)[number], targets: Target[] | null): Page => ({
      kind: "pick", title: `${title(e)}: name a role`,
      options: legalRoles(e.step, shape.deck ?? [], e.role.id).map(r => ({ id: r, role: r, label: roleName(r), detail: ROLE[r].blurb })),
      onPick: async r => { await send(e, targets ? { kind: "pick", targets, role: r } : { kind: "name", role: r }); },
    });
    /** Targets one page at a time, in order, for a step that takes several. */
    const nth = (e: (typeof entries)[number], picked: Target[]): Page => {
      const count = pickCount(e.step, shape);
      const options = legalTargets(e.step, mine.seat, shape).filter(t => !picked.some(p => !isVar(p) && sameSlot(p, t)));
      // What an earlier step will have told (the Phoenix's seat): a target like any other.
      const known = targetVars(e.step, mine.seat, shape, varsFor(e.role, e.step.id, v.settings.rules)).filter(x => !x.picked && !picked.some(p => isVar(p) && p.var === x.id));
      const say = (t: Target) => targetLabel(t, v, mine.seat, e.role.id);
      return {
        kind: "pick", title: count > 1 ? `${title(e)}: ${picked.length + 1} of ${count}` : title(e),
        options: [
          ...known.map(x => ({ id: x.id, label: x.label, detail: "What you will have learned by then" })),
          ...options.map(t => ({ id: `${t.k}${t.i}`, label: slotLabel(t, v, mine.seat), detail: picked.length ? `After ${picked.map(say).join(" → ")}` : count > 1 ? "First" : "Whatever you see before. Conditions are set in the plan panel." })),
          ...(e.step.optional && !picked.length ? [{ id: "skip", label: e.step.skipLabel ?? "Skip" }] : []),
        ],
        onPick: async id => {
          if (id === "skip") return send(e, { kind: "skip" });
          const t: Target = known.some(x => x.id === id) ? { var: id } : options.find(o => `${o.k}${o.i}` === id)!;
          const next = [...picked, t];
          if (next.length < count) return nth(e, next);
          if (e.step.names) return naming(e, next);
          await send(e, { kind: "pick", targets: next });
        },
      };
    };
    const forStep = (e: (typeof entries)[number]): Page => {
      if (e.step.pick) return nth(e, []);
      if (e.step.names) return naming(e, null);
      const ds = decisions(e.step, mine.seat, shape);
      return { kind: "pick", title: title(e), options: ds.map((d, i) => ({ id: String(i), label: decisionLabel(d, e.step, v, mine.seat) })), onPick: async i => { await send(e, ds[+i]); } };
    };
    if (entries.length === 1) return forStep(entries[0]);
    const planOf = (e: (typeof entries)[number]) => (e.as ? (mine.adoptPlans as Record<string, Record<string, unknown>>)?.[e.as]?.[e.step.id] : mine.plan[e.step.id]);
    return { kind: "pick", title: "Queue a night move", empty: "Nothing to decide now.", options: entries.map((e, i) => ({ id: String(i), label: title(e), detail: planOf(e) ? "Queued" : "Not decided" })), onPick: i => forStep(entries[+i]) };
  },
  "night.clearStep": env => {
    const v = env.view!, mine = v.game!.mine!;
    const own = (ROLE[mine.dealt].steps ?? []).filter(s => v.context.openSteps.includes(s.id) && mine.plan[s.id]).map(s => ({ id: s.id, label: s.title }));
    const plans = (mine.adoptPlans ?? {}) as Record<string, Record<string, unknown>>;
    const copies = Object.entries(plans).flatMap(([r, p]) => Object.keys(p ?? {}).map(step => ({ id: `${r}:${step}`, label: `If I become the ${roleName(r)}: ${ROLE[r]?.steps?.find(s => s.id === step)?.title ?? step}` })));
    return { kind: "pick", title: "Clear a queued move", empty: "Nothing is queued.", options: [...own, ...copies], onPick: async id => { const [a, b] = id.includes(":") ? id.split(":") : [null, id]; await env.exec("night.clearStep", { step: b, ...(a ? { as: a } : {}) }); } };
  },
  "notes.token": env => {
    const v = env.view!, mine = (v.game?.mine?.suspicions ?? {}) as Record<string, string[]>;
    return {
      kind: "pick", title: "Put a private token on…",
      options: [
        ...v.players.map(p => ({ id: tokenKey({ k: "p", i: p.seat }), label: p.me ? `${p.name} (you)` : p.name })),
        ...Array.from({ length: v.settings.centerCount }, (_, i) => ({ id: tokenKey({ k: "c", i }), label: `Centre ${i + 1}` })),
      ].map(o => ({ ...o, detail: mine[o.id]?.length ? `Your tokens: ${mine[o.id].map(tokenName).join(", ")}` : undefined })),
      onPick: key => {
        const on = mine[key] ?? [], at = tokenSlot(key);
        return {
          kind: "pick", title: `Token on ${at.k === "c" ? `Centre ${at.i + 1}` : v.players.find(p => p.seat === at.i)?.name ?? `seat ${at.i}`} (only you see it)`,
          options: tokenChoices(v.settings.deck as RoleId[]).map(t => ({ id: t, label: tokenName(t), role: tokenRole(t) ?? undefined, detail: on.includes(t) ? "On: choose to take it off" : undefined })),
          onPick: async token => { await env.exec("notes.token", { ...(at.k === "c" ? { center: at.i } : { seat: at.i }), token, on: !on.includes(token) }); },
        };
      },
    };
  },
  "day.vote": env => ({
    kind: "pick", title: "Vote to eliminate",
    options: (env.view?.players ?? []).filter(p => !p.me).map(p => ({ id: String(p.seat), label: p.name, detail: env.view?.game?.mine?.vote === p.seat ? "Your current vote" : p.bot ? "Practice bot" : undefined })),
    onPick: async seat => { await env.exec("day.vote", { seat: Number(seat) }); },
  }),
};
