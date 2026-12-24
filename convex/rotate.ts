import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action, type MutationCtx } from "./_generated/server";
import { surface } from "./errors";
import { secrets } from "./secrets";

// #region rotate
// A new data key for the caller's group, every value re-encrypted under it and
// swapped in one mutation. An action, because a new key needs one: `admit`
// signs the caller in and takes the limit first.
export const rotateMyKey = action({
  args: {},
  returns: v.object({ dekVersion: v.number() }),
  handler: surface(async (ctx): Promise<{ dekVersion: number }> => {
    const { group } = await ctx.runMutation(internal.admit.admit, {
      what: "rotate",
    });
    return await secrets.rotateGroup(ctx, { group });
  }),
});
// #endregion

// #region kek
// Rotating the keyring's key-encryption key (KEK) is an operator's step, so
// this demo shows it and doesn't offer it: nothing here is a Convex function.
//
// 1. Add a version to SECRETS_KEKS beside the old one, piped through stdin so
//    that no key is printed:
//
//    old="$(bunx --bun convex env get SECRETS_KEKS)" && [ -n "$old" ] &&
//      printf '%s,demo:2:%s' "$old" "$(openssl rand -base64 32)" |
//      bunx --bun convex env set SECRETS_KEKS
//
//    Run `check`: its `versions` step lists both.
// 2. Run `rotateKek`, below, from an internal mutation. A job re-wraps every
//    group's data key under version 2; data keys and values are unchanged.
// 3. When the job is finished with `unavailableCount: 0`, wait at least 30
//    minutes after step 1 and run it once more. Then page `events` back to
//    that job's `startedAt`: no `kek_rotated` event for the keyring means
//    every group is on version 2.
// 4. Remove the old entry. If a copy of the old key may survive anywhere, run
//    `rotateGroup` for every group before removing it.
// biome-ignore lint/correctness/noUnusedVariables: shown, never registered.
async function rotateKek(ctx: MutationCtx): Promise<{ jobId: string }> {
  return await secrets.rotateKek(ctx, { keyring: "demo" });
}
// #endregion
