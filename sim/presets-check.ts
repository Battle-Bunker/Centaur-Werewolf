/**
 * End-to-end check of presets against a running server: saving and loading through the dispatcher, ownership, the
 * tolerant load, export and import, the built-in presets and the recommended setup, and what an assistant may do.
 *   npx tsx sim/presets-check.ts
 */
import { ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api";
import { presetCode, RECOMMENDED_ID } from "../shared/presets";
import { RESEARCH_DECKS, recommendedDeck } from "../shared/roles";
import { CONVEX_URL, Refusal, connectSeat, rpc, run, token, tool, view } from "./lib";

let failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { console.log(`${ok ? "  ok  " : " FAIL "} ${name}${ok || !detail ? "" : `  →  ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`); if (!ok) failed++; };
/** The refusal's words, or null if the call went through. */
const refused = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return e instanceof Refusal ? e.message : String((e as { data?: unknown }).data ?? (e as Error).message); } };
const convex = new ConvexHttpClient(CONVEX_URL);
const list = (code: string, tok: string) => convex.query(api.presets.list, { code, token: tok });
type R = Record<string, unknown>;

const ada = token(), bo = token(), cy = token();
const { code } = (await run("room.create", ada, undefined, { name: "Ada", playtest: true })) as { code: string };
for (const [t, name] of [[bo, "Bo"], [cy, "Cy"]] as const) await run("room.join", t, undefined, { code, name });
for (let i = 0; i < 2; i++) await run("room.addBot", ada, code);
console.log(`room ${code}: 5 at the table`);

console.log("\nbuilt-in presets and the recommended setup");
const first = (await list(code, ada))!;
check("the list has the four research decks and the one that follows the table", first.builtIn.length === 5 && first.builtIn[0].id === RECOMMENDED_ID && first.builtIn[0].name === "Two-Foal Pale Pyre" && first.mine.length === 0, first.builtIn.map(b => b.name));
await run("setup.setTimer", ada, code, { timer: "day", seconds: 420 });
await run("setup.setRule", ada, code, { rule: "nightNoise", value: 30 });
const rec = (await run("setup.useRecommended", ada, code)) as R;
let v = (await view(code, ada))!;
check("\"Use the recommended setup\" is the built-in preset for the table", JSON.stringify(v.settings.deck) === JSON.stringify(RESEARCH_DECKS[5]) && v.preset?.name === "Two-Foal Pale Pyre" && v.preset.builtIn && !v.preset.modified && rec.loaded === "Two-Foal Pale Pyre", v.preset);
check("a built-in resets the rules and leaves the timers", v.settings.rules.nightNoise === 0 && v.settings.daySeconds === 420);
check("everyone sees where the setup came from", (await view(code, bo))!.preset?.name === "Two-Foal Pale Pyre");
await run("setup.setCenter", ada, code, { count: 4 });
v = (await view(code, ada))!;
check("a change by hand shows as modified", v.preset?.modified === true);
await run("setup.useRecommended", ada, code);
v = (await view(code, ada))!;
check("the recommended setup adapts to the centre", JSON.stringify(v.settings.deck) === JSON.stringify(recommendedDeck(5, 4)) && v.settings.centerCount === 4 && v.preset?.name === "Two-Foal Pale Pyre, adapted", v.preset);
const eight = (await run("preset.load", ada, code, { preset: "builtin:pyre-eight" })) as R;
v = (await view(code, ada))!;
check("a deck for 8 loads at a table of 5, with the usual guidance", v.settings.deck.length === 11 && v.settings.centerCount === 3 && /The deck needs 8 cards/.test(String(eight.deckProblem)) && v.settings.rules.bloodPriceCondemned === true, eight);
check("a non-host cannot load", /Only the host/.test((await refused(run("preset.load", bo, code, { preset: "builtin:pyre-six" }))) ?? ""));
check("load needs exactly one of preset and text", !!(await refused(run("preset.load", ada, code, {}))) && !!(await refused(run("preset.load", ada, code, { preset: "builtin:pyre-six", text: "x" }))));
check("an unknown built-in is refused", /no such built-in/.test((await refused(run("preset.load", ada, code, { preset: "builtin:nope" }))) ?? ""));

console.log("\nsaving and loading your own");
const deck = ["werewolf", "sage", "werewolf", "rustler", "phoenix", "lure", "centaur", "sentry", "hush"];
for (const role of v.settings.deck) await run("setup.removeRole", ada, code, { role });
for (const role of deck) await run("setup.addRole", ada, code, { role });
await run("setup.setCenter", ada, code, { count: 4 });
for (const [timer, seconds] of [["dusk", 1], ["day", 600], ["vote", 45]] as const) await run("setup.setTimer", ada, code, { timer, seconds });
for (const [rule, value] of [["nightNoise", 25], ["bloodPrice", false], ["census", "three"], ["openingStatements", true], ["openingSeconds", 90], ["eliminationVotes", 3], ["cutSeconds", 30]] as const) await run("setup.setRule", ada, code, { rule, value });
await run("setup.fixDeal", ada, code, { seed: 11, nightSeed: 12 });
const before = (await view(code, ada))!.settings;
const saved = (await run("preset.save", ada, code, { name: "  Friday   night " })) as { id: string; name: string };
v = (await view(code, ada))!;
check("saved under a clean name, and the table says so", saved.name === "Friday night" && v.preset?.name === "Friday night" && v.preset.mine && !v.preset.modified && v.preset.id === saved.id, v.preset);
check("the same name again is refused unless it replaces", /already have a preset named/.test((await refused(run("preset.save", ada, code, { name: "friday NIGHT" }))) ?? ""));
const exported = (await run("preset.export", ada, code, { preset: saved.id })) as { code: string; json: string; name: string };
const json = JSON.parse(exported.json) as { v: number; name: string; config: R };
check("the export holds the whole setup and no play-test scenario", json.v === 1 && JSON.stringify(json.config.deck) === JSON.stringify(deck) && json.config.centerCount === 4 && json.config.duskSeconds === 1 && json.config.voteSeconds === 45 && (json.config.rules as R).nightNoise === 25 && (json.config.rules as R).census === "three" && !/seed|fixedDeal/i.test(exported.json) && exported.code.startsWith("cwp."), json.config);

// A new room, as the same browser: the preset is there, and loads whole.
const { code: code2 } = (await run("room.create", ada, undefined, { name: "Ada" })) as { code: string };
await run("room.join", bo, undefined, { code: code2, name: "Bo" });
check("the owner's presets follow them to another room", (await list(code2, ada))!.mine.map(p => p.name).join() === "Friday night");
const loaded = (await run("preset.load", ada, code2, { preset: saved.id })) as { dropped: string[]; notice: string };
const s2 = (await view(code2, ada))!.settings;
const same = (k: string) => JSON.stringify((s2 as R)[k]) === JSON.stringify((before as R)[k]);
check("loading it restores the deck in order, the centre, the vote and day timers and every rule", ["deck", "centerCount", "daySeconds", "voteSeconds", "rules"].every(same), s2);
check("a one-second dusk is a play-test table's: left out at an ordinary one, with a notice", s2.duskSeconds === 60 && loaded.dropped.length === 1 && /dusk timer/.test(loaded.notice), loaded);
check("the fixed deal stayed behind", (await view(code2, ada))!.fixedDeal === false && (await view(code, ada))!.fixedDeal === true);

console.log("\nownership");
check("another person's list does not show it", (await list(code2, bo))!.mine.length === 0);
for (const [what, call] of [
  ["export", run("preset.export", bo, code2, { preset: saved.id })], ["rename", run("preset.rename", bo, code2, { preset: saved.id, name: "Mine now" })],
  ["delete", run("preset.delete", bo, code2, { preset: saved.id })], ["duplicate", run("preset.duplicate", bo, code2, { preset: saved.id })],
  ["save over", run("preset.save", bo, code2, { name: "Mine now", replace: saved.id })],
] as const) check(`another person cannot ${what} it`, /not one of your presets/.test((await refused(call)) ?? ""));
await run("room.leave", ada, code2);
check("as host, another person still cannot load it", /not one of your presets/.test((await refused(run("preset.load", bo, code2, { preset: saved.id }))) ?? ""));
check("a made-up id answers the same", /not one of your presets/.test((await refused(run("preset.load", bo, code2, { preset: "not-an-id" }))) ?? ""));
check("someone outside the room gets no list", (await list(code, token())) === null);
check("a built-in cannot be renamed or deleted", /not one of your presets/.test((await refused(run("preset.rename", ada, code, { preset: "builtin:pyre-six", name: "x" }))) ?? "") && /not one of your presets/.test((await refused(run("preset.delete", ada, code, { preset: "builtin:pyre-six" }))) ?? ""));

console.log("\nrename, duplicate, overwrite, delete");
await run("preset.rename", ada, code, { preset: saved.id, name: "Saturday" });
check("renamed, here and on the table that shows it", (await list(code, ada))!.mine[0].name === "Saturday" && (await view(code, ada))!.preset?.name === "Saturday");
const copy = (await run("preset.duplicate", ada, code, { preset: saved.id })) as { id: string; name: string };
const copy2 = (await run("preset.duplicate", ada, code, { preset: "builtin:pyre-seven", name: "Saturday" })) as { id: string; name: string };
check("duplicates get free names", copy.name === "Saturday copy" && copy2.name === "Saturday 2", [copy, copy2]);
await run("setup.setRule", ada, code, { rule: "nightNoise", value: 5 });
check("a change marks the table modified", (await view(code, ada))!.preset?.modified === true);
await run("preset.save", ada, code, { name: "Saturday", replace: saved.id });
const again = JSON.parse(((await run("preset.export", ada, code, { preset: saved.id })) as { json: string }).json) as { config: { rules: R } };
check("saving over it stores the change and clears the mark", again.config.rules.nightNoise === 5 && (await view(code, ada))!.preset?.modified === false && (await list(code, ada))!.mine.length === 3);
await run("preset.delete", ada, code, { preset: copy.id });
check("deleted", (await list(code, ada))!.mine.map(p => p.name).join() === "Saturday,Saturday 2");
check("a non-host may save the table's setup for themselves, without renaming the table's", !!(await run("preset.save", bo, code, { name: "Bo's copy" })) && (await view(code, ada))!.preset?.name === "Saturday" && (await list(code, bo))!.mine.length === 1);

console.log("\nimport, and loading text (untrusted)");
const imported = (await run("preset.import", bo, code, { text: exported.code })) as { id: string; name: string };
check("a shared code imports under its name", imported.name === "Friday night" && (await list(code, bo))!.mine.length === 2);
check("JSON imports too, and a taken name gets a number", ((await run("preset.import", bo, code, { text: exported.json })) as { name: string }).name === "Friday night 2");
for (const [what, text, expect] of [["garbage", "hello", /not a preset/], ["a damaged code", "cwp.@@@", /damaged/], ["JSON without a version", "{\"name\":\"x\",\"config\":{}}", /version/], ["an oversized configuration", JSON.stringify({ v: 1, name: "big", config: { deck: Array(900).fill("werewolf") } }), /too large/], ["a hostile key", "{\"v\":1,\"name\":\"x\",\"config\":{\"__proto__\":{\"a\":1}}}", /not allowed/]] as const)
  check(`${what} is refused`, expect.test((await refused(run("preset.import", bo, code, { text }))) ?? ""));
const odd = presetCode({ v: 1, name: "From long ago", config: { deck: ["werewolf", "sagittarius", "sage", "centaur"], rules: { nightNoise: 10, moonTax: true }, nightOrder: ["sage", ["werewolf", "werewolf"]], fixedDeal: { seed: 1 }, daySeconds: 5 } });
const tolerant = (await run("preset.load", ada, code, { text: odd })) as { dropped: string[]; notice: string; loaded: string };
v = (await view(code, ada))!;
check("text loads directly, skipping what does not exist and saying what", tolerant.loaded === "From long ago" && JSON.stringify(v.settings.deck) === JSON.stringify(["werewolf", "sage", "centaur"]) && v.settings.rules.nightNoise === 10 && v.settings.daySeconds === 300 && tolerant.dropped.length === 5 && v.preset?.source === "import", tolerant);
check("…and the table's own fixed deal is untouched", v.fixedDeal === true && v.settings.fixedDeal?.seed === 11);
check("an old preset's missing settings took defaults", v.settings.centerCount === 3 && v.settings.duskSeconds === 60 && v.settings.rules.bloodPrice === true);
const many = await (async () => { for (let i = 0; i < 40; i++) { const r = await refused(run("preset.save", cy, code, { name: `P${i}` })); if (r) return { i, r }; } return null; })();
check("one person keeps at most 30", many?.i === 30 && /most one person can keep/.test(many.r), many);

console.log("\nan assistant");
const hostKey = (await connectSeat(ada, code, "host", "presets")).key;
const actKey = (await connectSeat(bo, code, "act", "presets")).key;
const names = async (key: string) => ((await rpc(key, "tools/list")).body.result.tools as { name: string }[]).map(t => t.name).filter(n => n.startsWith("preset_")).sort().join();
check("a connection without presets:write sees list, export and load (load needs a host grant), and none of save, rename, duplicate, delete or import", (await names(hostKey)) === "preset_export,preset_list,preset_load" && (await names(actKey)) === "preset_export,preset_list,preset_load");
const seen = await tool<{ mine: { id: string; name: string }[]; builtIn: unknown[]; loaded: { name: string } }>(hostKey, "preset_list");
check("it lists its person's presets and the built-in ones", seen.mine.map(p => p.name).join() === "Saturday,Saturday 2" && seen.builtIn.length === 5 && seen.loaded.name === "From long ago", seen);
await tool(hostKey, "preset_load", { preset: seen.mine[0].id });
check("it loads one as host", (await view(code, ada))!.preset?.name === "Saturday" && (await view(code, ada))!.settings.duskSeconds === 1);
check("a play grant cannot load, and saving needs the account permission presets:write", /does not include "host"/.test((await refused(tool(actKey, "preset_load", { preset: "builtin:pyre-six" }))) ?? "") && /presets:write/.test((await refused(tool(hostKey, "preset_save", { name: "x" }))) ?? ""));
check("it can export the table's current setup", (await tool<{ code: string }>(hostKey, "preset_export")).code.startsWith("cwp."));

console.log("\nonly in the lobby");
await run("setup.clearDeal", ada, code);
await run("preset.load", ada, code, { preset: RECOMMENDED_ID });
await run("game.start", ada, code);
check("nothing loads once the game has begun", !!(await refused(run("preset.load", ada, code, { preset: RECOMMENDED_ID }))) && (await view(code, ada))!.phase === "night");
await run("game.abandon", ada, code);

console.log(failed ? `\n${failed} FAILED` : "\nall passed");
process.exit(failed ? 1 : 0);
