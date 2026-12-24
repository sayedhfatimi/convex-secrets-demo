import { SecretsError } from "@sayedhfatimi/convex-secrets";
import { ConvexError } from "convex/values";

export const BUSY = "The demo is busy, try again in a moment.";
export const DAILY_LIMIT =
  "The demo's daily limit is reached. Try again tomorrow.";
export const TOO_FAST = "Slow down a little, then try again.";
export const YOUR_LIMIT = "You have 10 secrets. Delete one first.";
export const SIGN_IN = "Sign in to use the demo.";

/** Refuse with a message production shows (it redacts plain `Error`s). */
export function refuse(code: string, message: string): never {
  throw new ConvexError({ code, message });
}

// #region surface
/**
 * Wrap a public handler. The component's client throws a `SecretsError`, a
 * plain `Error` that production redacts, so re-throw it as `ConvexError`
 * data: the code, the message and identifiers only. Anything else passes
 * through unchanged.
 *
 * TypeScript infers `ctx` and the result through the wrapper, but not the
 * args: annotate them (`async (ctx, { name }: { name: string })`), which is
 * checked against the `args` validator. A destructured, unannotated
 * parameter would be `any`.
 */
export function surface<Ctx, Args extends unknown[], R>(
  fn: (ctx: Ctx, ...args: Args) => Promise<R>,
): (ctx: Ctx, ...args: Args) => Promise<R> {
  return async (ctx, ...args) => {
    try {
      return await fn(ctx, ...args);
    } catch (error) {
      if (!(error instanceof SecretsError)) throw error;
      const { code, message, keyring, group, secretName } = error;
      throw new ConvexError({
        code,
        message,
        ...(keyring !== undefined && { keyring }),
        ...(group !== undefined && { group }),
        ...(secretName !== undefined && { name: secretName }),
      });
    }
  };
}
// #endregion
