/**
 * The account tools of the MCP server that are not app commands (shared/commands.ts ACCOUNT_TOOLS): what an assistant
 * may do for a person's account outside any room. convex/mcp.ts has already checked the connection and the account
 * permission each needs; these act for `user`, the account the connection belongs to, and nothing else.
 */
import { v } from "convex/values";
import { internalQuery } from "./_generated/server";
import { internalMutation } from "./recorded";
import * as presets from "./presets";

/** rooms_list: the tables the person sits at. */
export const rooms = internalQuery({
  args: { user: v.string() },
  handler: async (ctx, { user }) => {
    const seats = await ctx.db.query("players").withIndex("user", q => q.eq("user", user)).collect();
    const out = [];
    for (const p of seats) {
      const room = await ctx.db.get(p.room);
      if (room) out.push({ code: room.code, name: p.name, host: room.host === p._id, phase: room.phase, players: (await ctx.db.query("players").withIndex("room", q => q.eq("room", room._id)).collect()).length });
    }
    return { rooms: out };
  },
});

export const presetList = internalQuery({ args: { user: v.string() }, handler: (ctx, { user }) => presets.listForOwner(ctx, user) });
export const presetExport = internalQuery({ args: { user: v.string(), preset: v.optional(v.string()) }, handler: (ctx, { user, preset }) => presets.exportForOwner(ctx, user, preset) });

/** preset_import, preset_rename, preset_duplicate, preset_delete: arguments already validated against the registry's schema. */
export const presetWrite = internalMutation({
  args: { user: v.string(), id: v.string(), args: v.any() },
  handler: async (ctx, { user, id, args }) => {
    if (id === "preset.import") return presets.importFor(ctx, user, args);
    if (id === "preset.rename") return presets.renameFor(ctx, user, args);
    if (id === "preset.duplicate") return presets.duplicateFor(ctx, user, null, args);
    if (id === "preset.delete") return presets.removeFor(ctx, user, args);
    throw new Error(`Unknown preset tool ${id}`);
  },
});
