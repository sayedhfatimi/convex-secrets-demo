import type { CheckReport } from "@sayedhfatimi/convex-secrets";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action } from "./_generated/server";
import { surface } from "./errors";
import { secrets } from "./secrets";

// #region check
// A readiness round trip through the keyring: its keys are present, a new data
// key wraps, unwraps and seals, and no group needs a KEK version that is gone.
// An action; `admit` signs the caller in and takes the global limit first.
const vReport = v.array(
  v.object({
    keyring: v.string(),
    kind: v.union(v.literal("env"), v.literal("aws-kms")),
    ok: v.boolean(),
    latencyMs: v.optional(v.number()),
    steps: v.array(
      v.object({
        step: v.string(),
        ok: v.boolean(),
        detail: v.optional(v.string()),
      }),
    ),
    versions: v.optional(v.array(v.number())),
    groupsNeedingMissingVersions: v.optional(v.number()),
    causes: v.optional(v.array(v.string())),
  }),
);

export const runCheck = action({
  args: {},
  returns: vReport,
  handler: surface(async (ctx): Promise<CheckReport> => {
    await ctx.runMutation(internal.admit.admit, { what: "check" });
    return await secrets.check(ctx, { keyring: "demo" });
  }),
});
// #endregion
