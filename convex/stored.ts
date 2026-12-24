import { v } from "convex/values";
import { query } from "./_generated/server";
import { surface } from "./errors";
import { requirePerson } from "./guard";
import { secrets } from "./secrets";

// #region stored
// What the database holds for the caller's group: ciphertexts, which are
// useless without the data key, and versions. No value and no key.
export const storedRecords = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      dekVersion: v.number(),
      formatVersion: v.number(),
      secrets: v.array(
        v.object({
          name: v.string(),
          ciphertext: v.string(),
          bytes: v.number(),
          updatedAt: v.number(),
        }),
      ),
    }),
  ),
  handler: surface(async (ctx) => {
    const { group } = await requirePerson(ctx);
    const sealed = await secrets.sealed(ctx, { group });
    if (sealed === null) return null;
    return {
      dekVersion: sealed.dekVersion,
      formatVersion: sealed.formatVersion,
      secrets: sealed.secrets.map(({ name, ciphertext, updatedAt }) => ({
        name,
        ciphertext,
        // Version byte, nonce, ciphertext and tag: the value's bytes plus 29.
        bytes: atob(ciphertext).length,
        updatedAt,
      })),
    };
  }),
});
// #endregion
