/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as activity from "../activity.js";
import type * as admit from "../admit.js";
import type * as auth from "../auth.js";
import type * as check from "../check.js";
import type * as crons from "../crons.js";
import type * as errors from "../errors.js";
import type * as guard from "../guard.js";
import type * as limits from "../limits.js";
import type * as release from "../release.js";
import type * as retention from "../retention.js";
import type * as rotate from "../rotate.js";
import type * as secrets from "../secrets.js";
import type * as stored from "../stored.js";
import type * as use from "../use.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  activity: typeof activity;
  admit: typeof admit;
  auth: typeof auth;
  check: typeof check;
  crons: typeof crons;
  errors: typeof errors;
  guard: typeof guard;
  limits: typeof limits;
  release: typeof release;
  retention: typeof retention;
  rotate: typeof rotate;
  secrets: typeof secrets;
  stored: typeof stored;
  use: typeof use;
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
  auth: import("@convex-dev/auth/_generated/component.js").ComponentApi<"auth">;
  authUsername: import("@convex-dev/auth/components/username/_generated/component.js").ComponentApi<"authUsername">;
  authPassword: import("@convex-dev/auth/components/password/_generated/component.js").ComponentApi<"authPassword">;
  secrets: import("@sayedhfatimi/convex-secrets/_generated/component.js").ComponentApi<"secrets">;
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
};
