import { SecretsError } from "@sayedhfatimi/convex-secrets";
import { ConvexError } from "convex/values";

export const BUSY = "The demo is busy, try again in a moment.";
export const DAILY_LIMIT =
  "The demo's daily limit is reached. Try again tomorrow.";
export const TOO_FAST = "Slow down a little, then try again.";
export const YOUR_LIMIT = "You have 10 secrets. Delete one first.";
export const YOUR_DAILY_PUTS = "You've used this session's puts for today.";
export const YOUR_DAILY_ROTATIONS =
  "You've used this session's rotations for today.";
export const YOUR_DAILY_RELEASES =
  "You've used this session's releases for today.";
export const YOUR_DAILY_GROUPS =
  "You've started over too many times today. Try again tomorrow.";
export const NO_SECRETS = "Put a secret first.";
export const ROTATING =
  "Your data key is being rotated. Try again in a moment.";
export const TOO_LONG = "Values in this demo are at most 256 bytes.";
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
 * Handlers annotate their args (`{ name }: { name: string }`): TypeScript can't
 * infer them through a wrapper, so unannotated ones are `unknown`.
 */
export function surface<Ctx, Args extends Record<string, unknown>[], R>(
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
