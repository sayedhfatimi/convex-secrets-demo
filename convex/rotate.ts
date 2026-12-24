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
// 2. Run `rotateKek`, below, from an internal mutation. It returns a job id at
//    once; the job runs on the scheduler and re-wraps every group's data key
//    under version 2, data keys and values unchanged.
// 3. Wait until that job is finished with `unavailableCount: 0`
//    (`job({ jobId })` says so), and until no call started before step 1 can
//    still be running: at least 30 minutes after it. Then run `rotateKek` once
//    more.
// 4. When that second job is finished, page `events` back to its `startedAt`
//    and confirm there is no `kek_rotated` event for the keyring. The job's
//    `done` also counts groups already on version 2, so it doesn't tell. Then
//    every group is under version 2.
// 5. A backup taken before the rotation holds the same data keys wrapped under
//    version 1. If a copy of that key may survive anywhere (a leak, say), run
//    `rotateGroup` for every group before removing it, and destroy every copy
//    of the old version. After a leak that only protects values written
//    afterwards: rotate the values themselves at their source too.
// 6. Remove the old entry. `check` then reports
//    `groupsNeedingMissingVersions: 0`.
async function rotateKek(ctx: MutationCtx): Promise<{ jobId: string }> {
  return await secrets.rotateKek(ctx, { keyring: "demo" });
}
// #endregion

// Marks `rotateKek` as used: it is shown on the page and never registered.
void rotateKek;
