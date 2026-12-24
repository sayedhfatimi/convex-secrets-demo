import { Secrets } from "@sayedhfatimi/convex-secrets";
import { ConvexError, v } from "convex/values";
import { components, internal } from "./_generated/api";
import { action, internalMutation, mutation, query } from "./_generated/server";
import {
  DAILY_LIMIT,
  refuse,
  surface,
  TOO_LONG,
  YOUR_DAILY_GROUPS,
  YOUR_DAILY_PUTS,
  YOUR_LIMIT,
} from "./errors";
import { groupOf, requirePerson, throttle } from "./guard";
import { rateLimiter } from "./limits";

/** The demo's caps, under the component's 100 secrets and 32 KiB. */
const MAX_SECRETS = 10;
const MAX_VALUE_BYTES = 256;

// #region keyring
// One env keyring, its key in the deployment's SECRETS_KEKS. Release is off
// by default in the component; it is on for this keyring only, so that the
// release panel works.
export const secrets = new Secrets(components.secrets, {
  keyrings: { demo: { kek: "env", releasable: true } },
});
// #endregion

const vHint = v.union(
  v.literal("none"),
  v.literal("last4"),
  v.literal("first8"),
  v.object({ text: v.string() }),
);

type PutArgs = {
  name: string;
  value: string;
  hint: "none" | "last4" | "first8" | { text: string };
};

const putArgs = { name: v.string(), value: v.string(), hint: vHint };

// #region put
const byteLength = (value: string): number =>
  new TextEncoder().encode(value).length;
const isTooLong = (bytes: number): boolean => bytes > MAX_VALUE_BYTES;

// An action, because making the group's data key needs one. It runs two
// mutations: `admitPut` commits what a put costs the person even if it is
// refused, and `putChecked` does the put, where a refusal rolls back the
// shared budgets and the cap together.
export const putSecret = action({
  args: putArgs,
  returns: v.null(),
  handler: surface(async (ctx, args: PutArgs): Promise<null> => {
    const admitted = await ctx.runMutation(internal.secrets.admitPut, {
      bytes: byteLength(args.value),
    });
    if ("refusal" in admitted) {
      refuse(admitted.refusal.code, admitted.refusal.message);
    }
    const { userId, group } = await requirePerson(ctx);
    // Only when there is no group yet; idempotent if another put made one.
    const { created } = admitted.create
      ? await secrets.createGroup(ctx, { group, keyring: "demo" })
      : { created: false };
    try {
      await ctx.runMutation(internal.secrets.putChecked, args);
    } catch (error) {
      // Erased while this put ran, after retention had passed: nothing else
      // would delete the group just made.
      if (
        created &&
        error instanceof ConvexError &&
        error.data?.code === "UNAUTHENTICATED"
      ) {
        await ctx.runMutation(internal.secrets.deleteOrphan, { userId });
      }
      throw error;
    }
    return null;
  }),
});

type Admitted =
  | { create: boolean }
  | { refusal: { code: string; message: string } };

/**
 * The first step of a put. It takes the person's `writes` token and, before
 * their group is made, checks the puts limits (`putChecked` takes them) and
 * takes one of `groupsPerPerson`. It returns a refusal rather than throwing
 * it, so that the `writes` token stays taken.
 */
export const admitPut = internalMutation({
  args: { bytes: v.number() },
  returns: v.union(
    v.object({ create: v.boolean() }),
    v.object({
      refusal: v.object({ code: v.string(), message: v.string() }),
    }),
  ),
  handler: surface(
    async (ctx, { bytes }: { bytes: number }): Promise<Admitted> => {
      const { userId, group } = await requirePerson(ctx);
      await throttle(ctx, userId);
      if (isTooLong(bytes)) {
        return { refusal: { code: "TOO_LONG", message: TOO_LONG } };
      }
      if ((await secrets.sealed(ctx, { group })) !== null) {
        return { create: false };
      }
      // Checked here too, so a put they would refuse makes no group.
      const mine = await rateLimiter.check(ctx, "putsPerPerson", {
        key: userId,
      });
      if (!mine.ok) {
        return {
          refusal: { code: "YOUR_DAILY_LIMIT", message: YOUR_DAILY_PUTS },
        };
      }
      if (!(await rateLimiter.check(ctx, "putsDaily")).ok) {
        return { refusal: { code: "DAILY_LIMIT", message: DAILY_LIMIT } };
      }
      const { ok } = await rateLimiter.check(ctx, "groupsPerPerson", {
        key: userId,
      });
      if (!ok) {
        return {
          refusal: { code: "YOUR_DAILY_LIMIT", message: YOUR_DAILY_GROUPS },
        };
      }
      await rateLimiter.limit(ctx, "groupsPerPerson", { key: userId });
      return { create: true };
    },
  ),
});

export const putChecked = internalMutation({
  args: putArgs,
  returns: v.null(),
  handler: surface(async (ctx, { name, value, hint }: PutArgs) => {
    // The group comes from the caller here too, never from an argument.
    const { userId, group } = await requirePerson(ctx);
    const mine = await rateLimiter.check(ctx, "putsPerPerson", { key: userId });
    const daily = await rateLimiter.check(ctx, "putsDaily");
    if (!mine.ok) refuse("YOUR_DAILY_LIMIT", YOUR_DAILY_PUTS);
    if (!daily.ok) refuse("DAILY_LIMIT", DAILY_LIMIT);
    if (isTooLong(byteLength(value))) refuse("TOO_LONG", TOO_LONG);
    const stored = await secrets.list(ctx, { group });
    if (stored.length >= MAX_SECRETS && !stored.some((s) => s.name === name)) {
      refuse("YOUR_LIMIT", YOUR_LIMIT);
    }
    await secrets.put(ctx, { group, name, value, hint });
    await rateLimiter.limit(ctx, "putsPerPerson", { key: userId });
    await rateLimiter.limit(ctx, "putsDaily");
    return null;
  }),
});

/** Deletes the group of a person whose `users` row is gone, and only then. */
export const deleteOrphan = internalMutation({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    if ((await ctx.db.get("users", userId)) === null) {
      await secrets.deleteGroup(ctx, { group: groupOf(userId) });
    }
    return null;
  },
});
// #endregion

// #region list
export const listSecrets = query({
  args: {},
  returns: v.array(
    v.object({
      name: v.string(),
      hint: v.optional(v.string()),
      updatedAt: v.number(),
    }),
  ),
  handler: surface(async (ctx) => {
    const { group } = await requirePerson(ctx);
    const stored = await secrets.list(ctx, { group });
    // Names, hints and times: a list never carries a value.
    return stored.map(({ name, hint, updatedAt }) => ({
      name,
      updatedAt,
      ...(hint !== undefined && { hint }),
    }));
  }),
});
// #endregion

// #region delete
export const deleteSecret = mutation({
  args: { name: v.string() },
  returns: v.boolean(),
  handler: surface(async (ctx, { name }: { name: string }) => {
    const { userId, group } = await requirePerson(ctx);
    await throttle(ctx, userId);
    return await secrets.delete(ctx, { group, name });
  }),
});

/** Deletes the group: every secret of the caller's, and their data key. */
export const deleteAll = mutation({
  args: {},
  returns: v.boolean(),
  handler: surface(async (ctx) => {
    const { userId, group } = await requirePerson(ctx);
    await throttle(ctx, userId);
    return await secrets.deleteGroup(ctx, { group });
  }),
});
// #endregion
