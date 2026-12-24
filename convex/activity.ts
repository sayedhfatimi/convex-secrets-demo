import { v } from "convex/values";
import { query } from "./_generated/server";
import { surface } from "./errors";
import { requirePerson } from "./guard";
import { secrets } from "./secrets";

// #region activity
// The component's events for the caller's group only, newest first. `check`
// events are global, with no group, so they never appear here.
export const myActivity = query({
  args: {},
  returns: v.array(
    v.object({
      at: v.number(),
      kind: v.string(),
      name: v.optional(v.string()),
      purpose: v.optional(v.string()),
    }),
  ),
  handler: surface(async (ctx) => {
    const { group } = await requirePerson(ctx);
    const { page } = await secrets.events(ctx, { group, limit: 50 });
    return page.map(({ at, kind, name, purpose }) => ({
      at,
      kind,
      ...(name !== undefined && { name }),
      ...(purpose !== undefined && { purpose }),
    }));
  }),
});
// #endregion
