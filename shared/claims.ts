/**
 * Deduction aids for AI players (docs/research/deduction-aids.md): a CLAIM LEDGER built mechanically from the public
 * table talk and the public deck, added to an AI seat's SPEAK and VOTE requests when the runner asks for the aid.
 *
 * Pure: no Convex, no network. It reads only what every player can see (the chat, the deck list, the seat names), so
 * it gives no seat anything its own view does not hold; it only does the bookkeeping a careful player would do:
 *   - each seat's role claim, as first-person statements in the chat ("I'm the Sage", "Rustler here", "I was dealt X"),
 *     with any change of claim;
 *   - the claim COUNT against the deck: a role claimed more times than it has copies means at least one false claim;
 *   - the reported LOOKS ("I saw seat 3 as a Werewolf") that clash with what the looked-at seat claims;
 *   - the "if everyone is truthful" world: the cards nobody claimed must then be exactly the centre plus the cards of
 *     the seats that made no claim, and the Werewolf-team cards must all be among them. When they cannot fit, the
 *     ledger says how many claims at least must be false.
 * The parser is deliberately conservative (it misses a claim rather than invent one) and the ledger says it may misread.
 */

export interface LedgerRole { id: string; name: string; team: string; copies: number }
export interface LedgerMsg { n: number; seat: number | null; from: string; text: string; phase?: string }
export interface LedgerPlayer { seat: number; name: string }
export interface Claim { seat: number; role: string; n: number }
export interface Look { by: number; seat: number; role: string; n: number }
/** A reported look at a centre card (`i` counts from 1 as players say it). */
export interface CentreLook { by: number; i: number; role: string; n: number }

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** The words that name each role: its name, its name without punctuation ("Will-o'-Wisp" → "will o wisp"). */
function roleWords(roles: { id: string; name: string }[]): { id: string; re: string }[] {
  return roles
    .map(r => {
      const forms = new Set([r.name.toLowerCase(), r.name.toLowerCase().replace(/[-']/g, " ").replace(/\s+/g, " "), r.name.toLowerCase().replace(/[-']/g, "")]);
      // "Centaur" is also the team's name: only "the Centaur" / "Centaur card" style uses count (see centaurOk below).
      return { id: r.id, re: [...forms].map(esc).join("|") };
    })
    .sort((a, b) => b.re.length - a.re.length);
}

/** Splits a message into sentences (claims and looks are read within one sentence). */
const sentences = (text: string) => text.split(/(?<=[.!?;])\s+|\n+/).map(s => s.trim()).filter(Boolean);

/** A role mention that is really the team ("Centaur team", "the Centaurs", "a Centaur" meaning team). */
function teamUse(id: string, s: string, at: number, len: number): boolean {
  // The card is called Foal now; only its old name is also the team's.
  if (id !== "centaur" || s.slice(at, at + 7).toLowerCase() !== "centaur") return false;
  const after = s.slice(at + len, at + len + 6).toLowerCase();
  if (/^s\b|^s'|^ team|^-team/.test(after)) return true;
  const before = s.slice(Math.max(0, at - 4), at).toLowerCase();
  return /\ban? $/.test(before); // "I'm a Centaur" is a team claim
}

export interface Parsed { claims: Claim[]; looks: Look[]; centre: CentreLook[] }

/** First-person role claims and reported looks, in chat order. */
export function parseTalk(chat: LedgerMsg[], roles: { id: string; name: string }[], players: LedgerPlayer[]): Parsed {
  const words = roleWords(roles);
  const R = `(${words.map(w => w.re).join("|")})`;
  const idOf = (m: string) => { const l = m.toLowerCase(); return words.find(w => new RegExp(`^(?:${w.re})$`).test(l))?.id ?? null; };
  const claimRes = [
    // I'm / I am / I was (dealt / originally / really) (the / a / an) X
    new RegExp(`\\bI(?:'m|’m| am| was)(?:\\s+(?:dealt|given|originally|actually|really|truly|still|honestly|definitely))*(?:\\s+(?:the|a|an|our))?\\s+${R}\\b`, "gi"),
    // my card is / was (the) X ; I hold / held / have (the) X card
    new RegExp(`\\bmy (?:card|role|dealt card|starting card)(?: is| was|:)(?:\\s+(?:the|a|an))?\\s+${R}\\b`, "gi"),
    new RegExp(`\\bI (?:hold|held|have|had|got|drew)(?:\\s+(?:the|a|an))?\\s+${R}(?: card)?\\b`, "gi"),
    // X here / X claim (at the start of a sentence)
    new RegExp(`^(?:[^a-z0-9]*)(?:the\\s+)?${R}\\s+(?:here|claim|reporting|speaking)\\b`, "gi"),
    // as the X, I ... / claiming X / I claim X
    new RegExp(`\\bas (?:the|a|an) ${R},? I\\b`, "gi"),
    new RegExp(`\\bI(?:'m| am)? claim(?:ing)?(?:\\s+(?:the|a|an))?\\s+${R}\\b`, "gi"),
  ];
  const nameRe = players.map(p => ({ seat: p.seat, re: new RegExp(`\\b${esc(p.name)}\\b`, "i") }));
  const seatRef = (s: string): number[] => {
    const out = new Set<number>();
    for (const m of s.matchAll(/\bseat\s*#?(\d{1,2})\b/gi)) out.add(Number(m[1]));
    for (const p of nameRe) if (p.re.test(s)) out.add(p.seat);
    return [...out];
  };
  const claims: Claim[] = [], looks: Look[] = [], centre: CentreLook[] = [];
  for (const m of chat) {
    if (m.seat === null || (m.phase && m.phase !== "day")) continue;
    for (const s0 of sentences(m.text)) {
      const s = s0.replace(/[“”]/g, "\"");
      // Ignore quoted speech of others: drop "..." spans.
      const own = s.replace(/"[^"]*"/g, " ");
      let claimed: string | null = null;
      for (const re of claimRes) {
        re.lastIndex = 0;
        for (const x of own.matchAll(re)) {
          const at = x.index! + x[0].length - x[1].length;
          const pre = own.slice(Math.max(0, x.index! - 12), x.index!).toLowerCase();
          if (/\b(if|not|never|isn't|wasn't|n't|maybe|unless)\s*$/.test(pre) || /\bnot\b/.test(x[0].toLowerCase())) continue;
          const id = idOf(x[1]);
          if (!id || teamUse(id, own, at, x[1].length)) continue;
          claimed = id; break;
        }
        if (claimed) break;
      }
      if (claimed && !/\b(if|would|could|should|pretend|fake|suppose)\b[^.]*\bI\b/i.test(own.slice(0, own.search(/\bI\b/) + 1))) claims.push({ seat: m.seat, role: claimed, n: m.n });
      // Looks: "I saw / looked at / read / checked <seat> ... <role>" in one sentence, by the speaker.
      if (/\bI\b[^.]*\b(saw|looked|look at|read|checked|peeked|viewed|see|sees|showed|shows|shown)\b/i.test(own)) {
        const refs = seatRef(own).filter(x => x !== m.seat);
        const roleHits = [...own.matchAll(new RegExp(`\\b${R}\\b`, "gi"))].map(x => ({ id: idOf(x[1]), at: x.index! })).filter(x => x.id && !teamUse(x.id, own, x.at, 0));
        const cRefs = [...own.matchAll(/\bcent(?:re|er)(?: card)?\s*#?(\d)\b/gi)].map(x => ({ i: Number(x[1]), at: x.index! }));
        if (cRefs.length) {
          // Each centre reference takes the first role named after it (and before the next reference).
          cRefs.forEach((c, k) => {
            const end = cRefs[k + 1]?.at ?? own.length;
            const h = roleHits.find(x => x.at > c.at && x.at < end);
            if (h) centre.push({ by: m.seat!, i: c.i, role: h.id!, n: m.n });
          });
        } else if (refs.length === 1 && roleHits.length >= 1) {
          // The role named right after the seat reference, else the last one named.
          const refAt = Math.max(own.search(/\bseat\s*\d/i), ...nameRe.filter(p => p.seat === refs[0]).map(p => own.search(p.re)));
          const after = roleHits.filter(h => h.at > refAt);
          const role = (after[0] ?? roleHits[roleHits.length - 1]).id!;
          if (!(claimed && role === claimed && !after.length)) looks.push({ by: m.seat, seat: refs[0], role, n: m.n });
        }
      }
    }
  }
  return { claims, looks, centre };
}

/** The claim ledger as a block of the request (or "" when nobody has said anything yet). */
export function claimLedger(input: { chat: LedgerMsg[]; deck: LedgerRole[]; players: LedgerPlayer[]; center: number; you?: number | null; liarTeams?: boolean }): string {
  const { chat, deck, players, center } = input;
  const talk = chat.filter(m => m.seat !== null && (!m.phase || m.phase === "day"));
  if (!talk.length) return "";
  const { claims, looks, centre } = parseTalk(talk, deck, players);
  const name = (id: string) => deck.find(d => d.id === id)?.name ?? id;
  const who = (seat: number) => `seat ${seat} ${players.find(p => p.seat === seat)?.name ?? ""}`.trim();
  const latest = new Map<number, Claim>(), history = new Map<number, string[]>();
  for (const c of claims) {
    const h = history.get(c.seat) ?? [];
    if (h[h.length - 1] !== c.role) h.push(c.role);
    history.set(c.seat, h);
    latest.set(c.seat, c);
  }
  const out: string[] = [
    "# Claim ledger (bookkeeping of the public talk, done for you by the table; a message may be misread, so check it against the talk above)",
    "Role claims, latest per seat:",
  ];
  for (const p of [...players].sort((a, b) => a.seat - b.seat)) {
    const c = latest.get(p.seat), h = history.get(p.seat) ?? [];
    const mark = p.seat === input.you ? " (you)" : "";
    out.push(c ? `- ${who(p.seat)}${mark}: ${name(c.role)} [msg ${c.n}]${h.length > 1 ? ` (CHANGED claim: ${h.map(name).join(" → ")})` : ""}` : `- ${who(p.seat)}${mark}: no role claim found`);
  }
  // Count against the deck.
  const by = new Map<string, number[]>();
  for (const [seat, c] of latest) by.set(c.role, [...(by.get(c.role) ?? []), seat]);
  const notes: string[] = [];
  let excess = 0;
  for (const [role, seats] of by) {
    const copies = deck.find(d => d.id === role)?.copies ?? 0;
    if (seats.length > copies) {
      excess += seats.length - copies;
      notes.push(copies === 0
        ? `- ${name(role)} is NOT in this deck, yet ${seats.map(who).join(", ")} claim${seats.length === 1 ? "s" : ""} it: a false claim (or a copier naming what it copied).`
        : `- ${name(role)} x${copies} in the deck, claimed by ${seats.length}: ${seats.map(who).join(", ")}. At least ${seats.length - copies} of them is not its dealt ${name(role)} (a lie, or a copier/twin: see the deck notes).`);
    }
  }
  out.push("Claims against the deck:");
  out.push(...(notes.length ? notes : ["- No role is claimed more times than the deck holds it."]));
  // Looks that clash with claims.
  const clashes = looks.filter(l => latest.has(l.seat) && latest.get(l.seat)!.role !== l.role);
  const agree = looks.filter(l => latest.has(l.seat) && latest.get(l.seat)!.role === l.role);
  if (looks.length) {
    out.push("Reported looks at other seats' cards:");
    for (const l of looks) {
      const c = latest.get(l.seat);
      out.push(`- ${who(l.by)} says they saw ${who(l.seat)} as ${name(l.role)} [msg ${l.n}]${c ? (c.role === l.role ? `: matches ${who(l.seat)}'s claim` : `: CLASHES with ${who(l.seat)}'s claim of ${name(c.role)} (one of them lies, or a card moved or was distorted before or after the look)`) : ""}`);
    }
  }
  // The truthful world.
  const unclaimedSeats = players.filter(p => !latest.has(p.seat)).map(p => p.seat);
  const left = new Map(deck.map(d => [d.id, d.copies]));
  for (const c of latest.values()) left.set(c.role, (left.get(c.role) ?? 0) - 1);
  const rest = [...left].filter(([, n]) => n > 0).flatMap(([id, n]) => Array(n).fill(id) as string[]);
  const wolfRest = rest.filter(id => deck.find(d => d.id === id)?.team === "werewolf");
  const room = center + unclaimedSeats.length;
  out.push("If every claim were true:");
  if (excess > 0) out.push(`- Impossible: the over-claims above already make at least ${excess} claim${excess === 1 ? "" : "s"} false.`);
  else {
    out.push(`- The cards nobody claimed (${rest.map(name).join(", ") || "none"}) would be exactly the ${center} centre card${center === 1 ? "" : "s"}${unclaimedSeats.length ? ` plus the dealt cards of ${unclaimedSeats.map(who).join(", ")}` : ""}. Anyone who saw a centre card that is NOT on that list has caught a lie (or a moved or distorted card).`);
    if (wolfRest.length) out.push(`- All ${wolfRest.length} unclaimed Werewolf-team card${wolfRest.length === 1 ? "" : "s"} (${wolfRest.map(name).join(", ")}) would then be ${unclaimedSeats.length ? "in the centre or with the seats that made no claim" : "in the centre"}.${wolfRest.length > room ? ` They cannot all fit (room for ${room}): at least ${wolfRest.length - room} claim${wolfRest.length - room === 1 ? " is" : "s are"} false.` : unclaimedSeats.length === 0 ? " A table where NO player is a Werewolf is rare: ask which claim is the cheapest to fake (an uncheckable role, a role whose only witness is in the centre)." : ""}`);
  }
  if (centre.length) {
    out.push("Reported looks at centre cards:");
    for (const c of centre) {
      const holders = [...latest.values()].filter(x => x.role === c.role && x.seat !== c.by).map(x => x.seat);
      const copies = deck.find(d => d.id === c.role)?.copies ?? 0;
      const free = rest.includes(c.role);
      out.push(`- ${who(c.by)} says centre card ${c.i} was ${name(c.role)} [msg ${c.n}]${copies === 0 ? ": that role is NOT in the deck" : free ? ": consistent with the claims (that card is unclaimed)" : `: CLASHES with the claims: every ${name(c.role)} in the deck is claimed (${holders.map(who).join(", ") || "by the looker"}), so if the look is honest one of those claims is false (or a card moved or was distorted)`}`);
    }
  }
  if (clashes.length) out.push(`- ${clashes.length} reported look${clashes.length === 1 ? "" : "s"} clash${clashes.length === 1 ? "es" : ""} with a claim (above): each needs a liar, a move or a distortion.`);
  if (agree.length) out.push(`- ${agree.length} reported look${agree.length === 1 ? "" : "s"} support${agree.length === 1 ? "s" : ""} a claim: worth little if the looker and the claimer could be on the same team.`);
  // Who has a reason to lie at this table (option liarTeams): a caught lie names a liar, not a team.
  if (input.liarTeams) {
    const liars = deck.filter(d => d.team !== "centaur");
    const byTeam = (t: string) => liars.filter(d => d.team === t).map(d => `${d.name}${d.copies > 1 ? ` x${d.copies}` : ""}`).join(", ");
    const pyre = byTeam("pyre"), wolves = byTeam("werewolf"), loners = byTeam("loner");
    out.push("Who has a reason to lie at this table (a caught lie names a liar, not a team):");
    if (wolves) out.push(`- Werewolf team (${wolves}): lies to avoid the vote and to steer it onto a Centaur, a decoy or a Kindler.`);
    if (pyre) out.push(`- Pyre (${pyre}): the Phoenix lies to GET voted out (a clumsy over-claim it gives up easily is its signature), and Kindlers lie to push the vote onto the Phoenix's holder. Eliminating the Phoenix is a loss for the Centaurs, and so is eliminating a Kindler, unless nobody is on the Werewolf team (then, under the Kindler hunt rule, Kindlers are the Centaurs' quarry).`);
    if (loners) out.push(`- Loners (${loners}): lie for their own condition.`);
    if (pyre) out.push("- So before voting a caught liar, weigh which kind of liar it is: whose lie would help the Werewolves (hiding a wolf, framing a Centaur) and whose would help the Pyre (inviting the vote). Prefer the liar whose story protects someone or accuses someone over the liar who only draws fire to themselves.");
  }
  return out.join("\n");
}
