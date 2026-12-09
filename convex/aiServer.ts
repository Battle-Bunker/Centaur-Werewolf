/**
 * The SERVER driver for AI players: a Convex action that answers one AI turn by calling the Anthropic API. It runs only
 * where ANTHROPIC_API_KEY is set on the deployment (never in the repository); convex/ai.ts schedules it for each turn
 * of a room whose driver is the server. The request is built exactly as the external runner's is (shared/ai.ts), from
 * the seat's own view.
 */
import Anthropic from "@anthropic-ai/sdk";
import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { buildRequest, type AiTier, type AiTurnKind } from "../shared/ai";
import { callModel } from "./aiModel";
import { GAME_RULES } from "./agent";
declare const process: { env: Record<string, string | undefined> };

export const serve = internalAction({
  args: { turn: v.id("aiTurns") },
  handler: async (ctx, a) => {
    if (!process.env.ANTHROPIC_API_KEY) return;
    const [c] = await ctx.runMutation(internal.ai.claim, { turn: a.turn, by: "server" });
    if (!c) return;
    const view = await ctx.runQuery(internal.agent.view, { player: c.player, code: c.code, now: Date.now() });
    if (!view) return;
    const req = buildRequest({ kind: c.kind as AiTurnKind, view: { ...view, powers: c.powers }, rulesText: GAME_RULES, notes: c.notes, chatSeen: c.chatSeen, opening: c.opening, turnsLeft: c.turnsLeft, messagesLeft: c.messagesLeft, conversation: c.prior });
    const started = Date.now();
    try {
      const out = await callModel(new Anthropic(), req, c.tier as AiTier);
      await ctx.runMutation(internal.ai.answer, { turn: a.turn, answer: out.text, chatSeen: req.chatCount, meta: { driver: "server", model: out.model, costUsd: out.costUsd, usage: out.usage, ms: Date.now() - started, prompt: req.promptVersion }, sent: req.user, reply: out.content, seatBlock: req.seatBlock });
    } catch (e) {
      await ctx.runMutation(internal.ai.answer, { turn: a.turn, answer: null, chatSeen: req.chatCount, error: `model call failed: ${(e as Error).message}`, meta: { driver: "server", ms: Date.now() - started } });
    }
  },
});
