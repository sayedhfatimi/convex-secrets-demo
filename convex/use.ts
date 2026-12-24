import { v } from "convex/values";
import { mutation } from "./_generated/server";
import { surface } from "./errors";
import { requirePerson, throttle } from "./guard";
import { secrets } from "./secrets";

// #region check
/**
 * Whether the two strings have the same UTF-8 bytes, in time that depends on
 * the guess's length only: no early return at the first difference.
 */
export function sameBytes(guess: string, value: string): boolean {
  const encoder = new TextEncoder();
  const a = encoder.encode(guess);
  const b = encoder.encode(value);
  let difference = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) {
    difference |= (a[i] as number) ^ (b[i] ?? 0);
  }
  return difference === 0;
}

// The value is read and used here, and never leaves the server: the answer is
// only whether the guess matches it. The guess isn't stored or logged. A
// mutation, which an env keyring's group can be read in.
export const checkValue = mutation({
  args: { name: v.string(), guess: v.string() },
  returns: v.object({ match: v.boolean() }),
  handler: surface(
    async (ctx, { name, guess }: { name: string; guess: string }) => {
      const { userId, group } = await requirePerson(ctx);
      await throttle(ctx, userId);
      const value = await secrets.getOrThrow(ctx, { group, name });
      return { match: sameBytes(guess, value) };
    },
  ),
});
// #endregion
