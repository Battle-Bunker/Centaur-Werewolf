/**
 * The server driver's model call (convex/aiServer.ts), apart so it can be tested with a stub client. One request per
 * AI turn: the system prompt (prompt pack + table digest, cached: it is identical for every seat of the table) and
 * the seat's own message; the answer is the model's text, parsed by shared/ai.ts.
 */
import type Anthropic from "@anthropic-ai/sdk";
import type { AiRequest, AiTier } from "../shared/ai";

/** The model behind each tier (the only place a model id appears). */
export const TIER_MODEL: Record<AiTier, string> = { strong: "claude-opus-5-5", fast: "claude-sonnet-5-5" };
const EFFORT: Record<AiTier, "low" | "medium"> = { strong: "medium", fast: "low" };
/** List prices per million tokens (input, output, cache read, 5-minute cache write), for the cost recorded per turn. */
const PRICE: Record<AiTier, [number, number, number, number]> = { strong: [4, 20, 0.2, 5], fast: [2, 10, 0.1, 2.5] };

export type ModelClient = { beta: { messages: { create: (body: never) => Promise<unknown> } } };

export interface ModelAnswer { text: string; costUsd: number; usage: Record<string, number>; stop: string | null; model: string }

export async function callModel(client: ModelClient | Anthropic, req: AiRequest, tier: AiTier): Promise<ModelAnswer> {
  const model = TIER_MODEL[tier];
  const body = {
    model,
    max_tokens: 8000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: EFFORT[tier] },
    system: [{ type: "text", text: req.system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: req.user }],
  };
  const res = (await (client as ModelClient).beta.messages.create(body as never)) as { content: { type: string; text?: string }[]; usage: Record<string, number>; stop_reason: string | null };
  if (res.stop_reason === "refusal") throw new Error("the model declined this turn");
  const text = res.content.filter(b => b.type === "text").map(b => b.text ?? "").join("");
  const u = res.usage ?? {};
  const [i, o, r, w] = PRICE[tier];
  const costUsd = ((u.input_tokens ?? 0) * i + (u.output_tokens ?? 0) * o + (u.cache_read_input_tokens ?? 0) * r + (u.cache_creation_input_tokens ?? 0) * w) / 1e6;
  return { text, costUsd, usage: u, stop: res.stop_reason, model };
}
