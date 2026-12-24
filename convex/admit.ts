import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import {
  BUSY,
  NO_SECRETS,
  refuse,
  surface,
  YOUR_DAILY_RELEASES,
  YOUR_DAILY_ROTATIONS,
} from "./errors";
import { requirePerson, throttle } from "./guard";
import { rateLimiter } from "./limits";
import { secrets } from "./secrets";

type What = "rotate" | "release" | "check";

// #region admit
/**
 * The first step of a rotation, a release and a check, which have to be
 * actions: sign-in, something to act on, then check-then-limit, in one
 * transaction, so that a refusal spends nothing. What fails after this has
 * spent its token. A put has its own first step, `admitPut`.
 */
export const admit = internalMutation({
  args: {
    what: v.union(
      v.literal("rotate"),
      v.literal("release"),
      v.literal("check"),
    ),
  },
  returns: v.object({ group: v.string() }),
  handler: surface(async (ctx, { what }: { what: What }) => {
    const { userId, group } = await requirePerson(ctx);
    await throttle(ctx, userId);
    if (what === "check") {
      const { ok } = await rateLimiter.check(ctx, "checkNow");
      if (!ok) refuse("BUSY", BUSY);
      await rateLimiter.limit(ctx, "checkNow");
      return { group };
    }
    // A rotation needs the group; a release needs a secret in it, because
    // every release widens what has left the component.
    const something =
      what === "rotate"
        ? (await secrets.sealed(ctx, { group })) !== null
        : (await secrets.list(ctx, { group })).length > 0;
    if (!something) refuse("NO_SECRETS", NO_SECRETS);
    const [limit, message] =
      what === "rotate"
        ? (["rotationsPerPerson", YOUR_DAILY_ROTATIONS] as const)
        : (["releasesPerPerson", YOUR_DAILY_RELEASES] as const);
    const { ok } = await rateLimiter.check(ctx, limit, { key: userId });
    if (!ok) refuse("YOUR_DAILY_LIMIT", message);
    await rateLimiter.limit(ctx, limit, { key: userId });
    return { group };
  }),
});
// #endregion
