/// <reference types="vite/client" />
import { ConvexError } from "convex/values";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, components, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { groupOf } from "./guard";
import { rateLimiter } from "./limits";
import { MAX_ROUNDS, RETENTION_MS } from "./retention";
import { secrets } from "./secrets";
import { type Demo, drain, put, setup, signUp } from "./test.setup";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const HOUR = 3_600_000;

const PER_PERSON = [
  "writes",
  "putsPerPerson",
  "rotationsPerPerson",
  "releasesPerPerson",
  "groupsPerPerson",
] as const;

/** Runs retention and every round it schedules. */
async function erase(t: Demo) {
  await t.mutation(internal.retention.run, {});
  await drain(t);
}

const users = (t: Demo) => t.run((ctx) => ctx.db.query("users").collect());

const limitValues = (t: Demo, id: Id<"users">) =>
  t.run(async (ctx) => {
    const values: number[] = [];
    for (const name of PER_PERSON) {
      values.push((await rateLimiter.getValue(ctx, name, { key: id })).value);
    }
    return values;
  });

const stored = (t: Demo, id: Id<"users">) =>
  t.run(async (ctx) => ({
    list: await secrets.list(ctx, { group: groupOf(id) }),
    sealed: await secrets.sealed(ctx, { group: groupOf(id) }),
  }));

const sessions = (t: Demo, id: Id<"users">) =>
  t.run((ctx) =>
    ctx.runQuery(components.auth.public.listSessions, { userId: id }),
  );

const username = (t: Demo, id: Id<"users">) =>
  t.run((ctx) =>
    ctx.runQuery(components.authUsername.public.getUsername, { userId: id }),
  );

const events = (t: Demo, id: Id<"users">) =>
  t.run(
    async (ctx) =>
      (await secrets.events(ctx, { group: groupOf(id), limit: 200 })).page,
  );

describe("retention", () => {
  test("a person, their group, sessions, username and rate-limit keys are gone after 24 hours", async () => {
    vi.useFakeTimers();
    const { t } = setup();
    const person = await signUp(t);
    const { id } = person;
    await put(person, "openai-key");
    expect(await sessions(t, id)).toHaveLength(1);
    expect(await username(t, id)).not.toBeNull();
    vi.advanceTimersByTime(25 * HOUR);
    // Spent now: tokens spent a day ago would have refilled by themselves.
    await t.run(async (ctx) => {
      for (const name of PER_PERSON) {
        await rateLimiter.limit(ctx, name, { key: id, count: 3 });
      }
    });
    expect(await limitValues(t, id)).toEqual([7, 97, 17, 17, 17]);
    await erase(t);
    expect(await users(t)).toEqual([]);
    expect(await stored(t, id)).toEqual({ list: [], sealed: null });
    expect(await sessions(t, id)).toEqual([]);
    expect(await username(t, id)).toBeNull();
    expect(await limitValues(t, id)).toEqual([10, 100, 20, 20, 20]);
  });

  test("a person whose erasure throws doesn't stop the others", async () => {
    vi.useFakeTimers();
    const { t } = setup();
    const bad = await signUp(t);
    await put(bad, "openai-key");
    vi.advanceTimersByTime(5000);
    const good = await signUp(t);
    await put(good, "openai-key");
    vi.advanceTimersByTime(25 * HOUR);
    const real = secrets.deleteGroup.bind(secrets);
    const failing = vi
      .spyOn(secrets, "deleteGroup")
      .mockImplementation((ctx, args) =>
        args.group === groupOf(bad.id)
          ? Promise.reject(new Error("boom"))
          : real(ctx, args),
      );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await erase(t);
    expect((await users(t)).map((u) => u._id)).toEqual([bad.id]);
    expect((await stored(t, good.id)).sealed).toBeNull();
    expect((await stored(t, bad.id)).list).toHaveLength(1);
    expect(warn).toHaveBeenCalledWith(
      `retention: skipped person ${bad.id}: ERROR`,
    );
    // The next run retries them.
    failing.mockRestore();
    await erase(t);
    expect(await users(t)).toEqual([]);
    expect((await stored(t, bad.id)).sealed).toBeNull();
  });

  test("a skipped person's log carries a ConvexError's code", async () => {
    vi.useFakeTimers();
    const { t } = setup();
    const person = await signUp(t);
    vi.advanceTimersByTime(25 * HOUR);
    const failing = vi
      .spyOn(secrets, "deleteGroup")
      .mockRejectedValue(new ConvexError({ code: "BOOM" }));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await erase(t);
    expect(warn).toHaveBeenCalledWith(
      `retention: skipped person ${person.id}: BOOM`,
    );
    failing.mockRestore();
    warn.mockRestore();
  });

  test("events older than 24 hours are pruned", async () => {
    vi.useFakeTimers();
    const { t } = setup();
    const old = await signUp(t);
    await put(old, "openai-key");
    // More than the 500 one `pruneEvents` call deletes.
    await t.run(async (ctx) => {
      for (let i = 0; i < 520; i++) {
        await secrets.put(ctx, {
          group: groupOf(old.id),
          name: "openai-key",
          value: "demo-value",
        });
      }
    });
    vi.advanceTimersByTime(2 * HOUR);
    const fresh = await signUp(t);
    await put(fresh, "stripe-key");
    vi.advanceTimersByTime(23 * HOUR);
    await erase(t);
    // By their own age: the erased person's `group_deleted` record stays.
    expect((await events(t, old.id)).map((e) => e.kind)).toEqual([
      "group_deleted",
    ]);
    expect((await events(t, fresh.id)).map((e) => e.kind)).toEqual([
      "put",
      "group_created",
    ]);
    vi.advanceTimersByTime(25 * HOUR);
    await erase(t);
    const left = await t.run(
      async (ctx) => (await secrets.events(ctx, { limit: 200 })).page,
    );
    expect(left.map((e) => e.kind)).toEqual(["group_deleted"]);
  });

  test("a fresh person is untouched", async () => {
    vi.useFakeTimers();
    const { t } = setup();
    const person = await signUp(t);
    await put(person, "openai-key");
    vi.advanceTimersByTime(RETENTION_MS - HOUR);
    await erase(t);
    expect(await users(t)).toHaveLength(1);
    expect((await stored(t, person.id)).list).toHaveLength(1);
    expect((await stored(t, person.id)).sealed).not.toBeNull();
    expect(await sessions(t, person.id)).toHaveLength(1);
    expect(await username(t, person.id)).not.toBeNull();
    expect(await person.as.query(api.activity.myActivity, {})).toHaveLength(2);
  });

  test("a run stops at MAX_ROUNDS", async () => {
    vi.useFakeTimers();
    const { t } = setup();
    for (let i = 0; i < 3; i++) {
      vi.advanceTimersByTime(5000);
      await signUp(t);
    }
    vi.advanceTimersByTime(25 * HOUR);
    const pending = async () =>
      (
        await t.run((ctx) =>
          ctx.db.system.query("_scheduled_functions").collect(),
        )
      ).filter(
        (s) => s.name.includes("retention") && s.state.kind === "pending",
      );
    // At the cap: nothing is done, nothing is scheduled.
    await t.mutation(internal.retention.run, { round: MAX_ROUNDS });
    expect(await users(t)).toHaveLength(3);
    expect(await pending()).toHaveLength(0);
    // One round below: one person erased, the next round scheduled at the cap.
    await t.mutation(internal.retention.run, { round: MAX_ROUNDS - 1 });
    expect(await users(t)).toHaveLength(2);
    const next = await pending();
    expect(next).toHaveLength(1);
    expect((next[0]?.args[0] as { round?: number } | undefined)?.round).toBe(
      MAX_ROUNDS,
    );
  });
});
