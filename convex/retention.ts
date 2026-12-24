import { SecretsError } from "@sayedhfatimi/convex-secrets";
import { ConvexError, v } from "convex/values";
import { components, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { groupOf } from "./guard";
import { rateLimiter } from "./limits";
import { secrets } from "./secrets";

export const RETENTION_MS = 24 * 60 * 60 * 1000;
export const MAX_ROUNDS = 50;

/**
 * The one step that erases a person: their group (every secret and the wrapped
 * data key), then their sessions, username, limits and `users` row.
 */
async function erasePerson(
  ctx: MutationCtx,
  person: Id<"users">,
): Promise<void> {
  await secrets.deleteGroup(ctx, { group: groupOf(person) });
  // Convex Auth deletes a session row only on sign-out, reuse detection or
  // revocation, never on expiry, so revoke them here.
  const sessions = await ctx.runQuery(components.auth.public.listSessions, {
    userId: person,
  });
  if (sessions.length > 0) {
    await ctx.runMutation(components.auth.public.revokeSessions, {
      sessionIds: sessions.map((s) => s.sessionId),
    });
  }
  await ctx.runMutation(components.authUsername.public.deleteUsername, {
    userId: person,
  });
  for (const limit of [
    "writes",
    "putsPerPerson",
    "rotationsPerPerson",
    "releasesPerPerson",
    "groupsPerPerson",
  ] as const) {
    await rateLimiter.reset(ctx, limit, { key: person });
  }
  await ctx.db.delete("users", person);
}

// #region retention
/**
 * Every 5 minutes: erases people older than 24 hours, one step per mutation,
 * rescheduling itself until nobody is left or `MAX_ROUNDS` is reached; when
 * nobody is due, prunes the component's events older than 24 hours the same
 * way. A person whose step throws is skipped (`after` and `afterId` move past
 * them) so they cannot block the others; the next run retries. Events go by
 * their own age, not their person's: a late put's record and the
 * `group_deleted` record outlive the person by up to a day.
 */
export const run = internalMutation({
  args: {
    round: v.optional(v.number()),
    after: v.optional(v.number()),
    afterId: v.optional(v.id("users")),
  },
  returns: v.null(),
  handler: async (ctx, { round = 0, after, afterId }) => {
    if (round >= MAX_ROUNDS) return null;
    const cutoff = Date.now() - RETENTION_MS;
    const skipped = afterId ? await ctx.db.get("users", afterId) : null;
    let due: Doc<"users"> | null = null;
    for await (const u of ctx.db
      .query("users")
      .withIndex("by_createdAt", (q) =>
        q
          .gte("createdAt", after ?? Number.NEGATIVE_INFINITY)
          .lt("createdAt", cutoff),
      )) {
      if (
        skipped &&
        u.createdAt === skipped.createdAt &&
        u._creationTime <= skipped._creationTime
      ) {
        continue;
      }
      due = u;
      break;
    }
    let next: { after: number; afterId: Id<"users"> } | undefined =
      after === undefined || !afterId ? undefined : { after, afterId };
    if (!due) {
      const { more } = await secrets.pruneEvents(ctx, { before: cutoff });
      if (more) {
        await ctx.scheduler.runAfter(0, internal.retention.run, {
          round: round + 1,
          ...next,
        });
      }
      return null;
    }
    try {
      await erasePerson(ctx, due._id);
    } catch (e) {
      let code = "ERROR";
      if (e instanceof SecretsError) code = e.code;
      else if (e instanceof ConvexError && typeof e.data?.code === "string") {
        code = e.data.code;
      }
      console.warn(`retention: skipped person ${due._id}: ${code}`);
      next = { after: due.createdAt, afterId: due._id };
    }
    await ctx.scheduler.runAfter(0, internal.retention.run, {
      round: round + 1,
      ...next,
    });
    return null;
  },
});
// #endregion
