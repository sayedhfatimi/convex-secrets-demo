import {
  openSealed,
  type ReleasedKey,
  type SealedGroup,
} from "@sayedhfatimi/convex-secrets/envelope";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action } from "./_generated/server";
import { ROTATING, refuse, surface } from "./errors";
import { secrets } from "./secrets";
import { sameBytes } from "./use";

/**
 * A released key with the ciphertexts it opens: release first, then read. A
 * `rotateGroup` between the two would pair an old key with new ciphertexts, so
 * a `dekVersion` mismatch releases once more; still different means the group
 * is being rotated now, so fail and let the caller retry. `null` when there is
 * nothing left to open.
 */
export async function releaseAndPair(
  release: () => Promise<ReleasedKey>,
  read: () => Promise<SealedGroup | null>,
): Promise<{ key: ReleasedKey; sealed: SealedGroup } | null> {
  let key = await release();
  const sealed = await read();
  if (sealed === null || sealed.secrets.length === 0) return null;
  if (key.dekVersion !== sealed.dekVersion) {
    key = await release();
    if (key.dekVersion !== sealed.dekVersion) refuse("ROTATING", ROTATING);
  }
  return { key, sealed };
}

// #region release
// Opened here only to show that it works. In a real app the released key and
// the ciphertexts go to a trusted worker outside Convex, over an authenticated
// channel, and the worker opens them: https://convex-secrets.dev/releasing-keys/
// The data key and the values never leave this action: they aren't returned,
// logged or put in an error. `admit` signs the caller in, refuses an empty
// group (each release widens exposure) and takes the limit first.
export const releaseAndOpen = action({
  args: {},
  returns: v.array(
    v.object({
      name: v.string(),
      opened: v.literal(true),
      matches: v.boolean(),
    }),
  ),
  handler: surface(async (ctx) => {
    const { group } = await ctx.runMutation(internal.admit.admit, {
      what: "release",
    });
    const pair = await releaseAndPair(
      () => secrets.releaseKey(ctx, { group, purpose: "demo" }),
      () => secrets.sealed(ctx, { group }),
    );
    // Deleted since it was admitted: the release above is still recorded, as
    // in the docs' flow.
    if (pair === null) return [];
    const opened = await openSealed(pair.key, pair.sealed);
    return await Promise.all(
      Object.entries(opened).map(async ([name, value]) => {
        // Whether the worker's copy is the value the component reads now.
        const stored = await secrets.get(ctx, { group, name });
        return {
          name,
          opened: true as const,
          matches: stored.ok && sameBytes(value, stored.value),
        };
      }),
    );
  }),
});
// #endregion
