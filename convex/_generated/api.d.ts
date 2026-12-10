/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as account from "../account.js";
import type * as agent from "../agent.js";
import type * as ai from "../ai.js";
import type * as aiModel from "../aiModel.js";
import type * as aiServer from "../aiServer.js";
import type * as build from "../build.js";
import type * as commands from "../commands.js";
import type * as game from "../game.js";
import type * as grants from "../grants.js";
import type * as http from "../http.js";
import type * as identity from "../identity.js";
import type * as mcp from "../mcp.js";
import type * as mcpAuth from "../mcpAuth.js";
import type * as media from "../media.js";
import type * as presence from "../presence.js";
import type * as presets from "../presets.js";
import type * as rooms from "../rooms.js";
import type * as scope from "../scope.js";
import type * as timers from "../timers.js";
import type * as userAuth from "../userAuth.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  account: typeof account;
  agent: typeof agent;
  ai: typeof ai;
  aiModel: typeof aiModel;
  aiServer: typeof aiServer;
  build: typeof build;
  commands: typeof commands;
  game: typeof game;
  grants: typeof grants;
  http: typeof http;
  identity: typeof identity;
  mcp: typeof mcp;
  mcpAuth: typeof mcpAuth;
  media: typeof media;
  presence: typeof presence;
  presets: typeof presets;
  rooms: typeof rooms;
  scope: typeof scope;
  timers: typeof timers;
  userAuth: typeof userAuth;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  staticHosting: import("@convex-dev/static-hosting/_generated/component.js").ComponentApi<"staticHosting">;
  auth: import("@convex-dev/auth/_generated/component.js").ComponentApi<"auth">;
  betterAuth: import("../legacyBetterAuth/_generated/component.js").ComponentApi<"betterAuth">;
  authGoogle: import("@convex-dev/auth/components/google/_generated/component.js").ComponentApi<"authGoogle">;
};
