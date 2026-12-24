import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  /** One row per demo person; their secrets are the component's group of their id. */
  users: defineTable({ createdAt: v.number() }).index("by_createdAt", [
    "createdAt",
  ]),
});
