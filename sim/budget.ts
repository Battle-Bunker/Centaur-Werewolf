/**
 * The ONE budget meter for AI-player simulations (docs/research/cost-report.md, recommendation 1). Every model call
 * made by sim/ai-runner.ts (players, and any judge or tagger run through `spend`) records its CLI-reported cost here.
 * The running total is persisted to a file committed with the results; a game is refused when the projected total
 * would pass the cap; the total is printed after every game. One meter, one file: never run two runners with
 * separate budgets.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export interface BudgetFile {
  cap: number;
  total: number;
  calls: number;
  /** Cost by purpose: "player:plan", "player:speak", "player:vote", "judge", "tagger". */
  byKind: Record<string, { calls: number; usd: number }>;
  games: { label: string; at: string; usd: number; calls: number; players: number; note?: string }[];
  /** One-off spends outside games (smoke calls, judges). */
  other: { at: string; what: string; usd: number }[];
}

export class Budget {
  data: BudgetFile;
  constructor(readonly file: string, cap: number) {
    this.data = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { cap, total: 0, calls: 0, byKind: {}, games: [], other: [] };
    this.data.cap = cap;
    this.save();
  }
  get total() { this.reload(); return this.data.total; }
  get cap() { return this.data.cap; }
  get left() { return this.data.cap - this.data.total; }
  /** The file is the meter: re-read it before every change, so two processes (a runner, a tagger) add up. */
  private reload() {
    if (!existsSync(this.file)) return;
    for (let i = 0; ; i++) {
      try { const cap = this.data.cap; this.data = JSON.parse(readFileSync(this.file, "utf8")); this.data.cap = cap; return; } catch (e) { if (i > 50) throw e; }
    }
  }
  /** Records one model call. */
  spend(kind: string, usd: number) {
    this.reload();
    this.data.total += usd; this.data.calls++;
    const k = (this.data.byKind[kind] ??= { calls: 0, usd: 0 });
    k.calls++; k.usd += usd;
    this.save();
  }
  /** May a game whose projected cost is `projected` start? */
  allows(projected: number) { return this.total + projected <= this.data.cap; }
  game(label: string, usd: number, calls: number, players: number, note?: string) {
    this.reload();
    this.data.games.push({ label, at: new Date().toISOString(), usd: round(usd), calls, players, ...(note ? { note } : {}) });
    this.save();
  }
  other(what: string, usd: number) { this.reload(); this.data.other.push({ at: new Date().toISOString(), what, usd: round(usd) }); this.save(); }
  line() { return `budget: $${this.data.total.toFixed(2)} of $${this.data.cap} spent (${this.data.calls} calls), $${this.left.toFixed(2)} left`; }
  /** Atomic: written beside the file and renamed over it, so a reader never sees half a file. */
  private save() {
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify({ ...this.data, total: round(this.data.total) }, null, 1));
    renameSync(tmp, this.file);
  }
}
const round = (x: number) => Math.round(x * 10000) / 10000;
