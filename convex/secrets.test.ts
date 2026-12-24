/// <reference types="vite/client" />
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { rateLimiter } from "./limits";
import { RETENTION_MS } from "./retention";
import { secrets } from "./secrets";
import {
  type Demo,
  drain,
  type Person,
  put,
  refusal,
  setup,
  signUp,
} from "./test.setup";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const list = (person: Person) => person.as.query(api.secrets.listSecrets, {});

/** Give the person a full `writes` bucket again. */
const refill = (t: Demo, person: Id<"users">) =>
  t.run((ctx) => rateLimiter.reset(ctx, "writes", { key: person }));

/** Store `n` secrets, `s0` onwards, and refill the `writes` bucket. */
async function fill(t: Demo, person: Person, n: number): Promise<void> {
  for (let i = 0; i < n; i++) await put(person, `s${i}`);
  await refill(t, person.id);
}

/** What has been spent of every limit a put takes. */
const spent = (t: Demo, person: Id<"users">) =>
  t.run(async (ctx) => ({
    writes: (await rateLimiter.getValue(ctx, "writes", { key: person })).value,
    mine: (await rateLimiter.getValue(ctx, "putsPerPerson", { key: person }))
      .value,
    daily: (await rateLimiter.getValue(ctx, "putsDaily")).value,
  }));

describe("secrets", () => {
  test("put then list shows name and hint, never the value", async () => {
    const { t } = setup();
    const person = await signUp(t);
    const value = "demo-abcdefghijklmnopqrstuvwx";
    await put(person, "openai-key", value, "last4");
    await put(person, "stripe-key", value, { text: "the test key" });
    await put(person, "bybit-key", value);

    const rows = await list(person);

    expect(rows).toEqual(
      expect.arrayContaining([
        {
          name: "openai-key",
          hint: "••••uvwx",
          updatedAt: expect.any(Number),
        },
        {
          name: "stripe-key",
          hint: "the test key",
          updatedAt: expect.any(Number),
        },
        { name: "bybit-key", updatedAt: expect.any(Number) },
      ]),
    );
    expect(rows).toHaveLength(3);
    expect(JSON.stringify(rows)).not.toContain(value);
  });

  test("the 11th secret is YOUR_LIMIT", async () => {
    const { t } = setup();
    const person = await signUp(t);
    await fill(t, person, 10);

    expect(await refusal(put(person, "one-more"))).toEqual({
      code: "YOUR_LIMIT",
      message: "You have 10 secrets. Delete one first.",
    });
    // Re-putting a stored name is allowed at 10.
    await put(person, "s3", "demo-again");
    expect(await list(person)).toHaveLength(10);
  });

  test("a burst of 15 concurrent puts stores at most 10", async () => {
    // Frozen time: the bucket doesn't refill during the burst.
    vi.useFakeTimers();
    const { t } = setup();
    const person = await signUp(t);
    // Half full with a full bucket: the burst meets both the cap and the
    // bucket.
    await fill(t, person, 5);

    const results = await Promise.allSettled(
      Array.from({ length: 15 }, (_, i) => put(person, `burst-${i}`)),
    );

    expect(await list(person)).toHaveLength(10);
    const refused = results.flatMap((r) =>
      r.status === "rejected" ? [r.reason.data.code] : [],
    );
    // Each put takes a writes token, refused or not: the bucket of 10 lets
    // ten through to the cap and stops the other five.
    expect(refused.sort()).toEqual([
      ...Array(5).fill("TOO_FAST"),
      ...Array(5).fill("YOUR_LIMIT"),
    ]);
  });

  test("a refused put spends no shared budget", async () => {
    vi.useFakeTimers();
    const { t } = setup();
    const person = await signUp(t);
    await fill(t, person, 9);
    await put(person, "s9");
    const before = await spent(t, person.id);
    // The shared budgets are untouched; the person's writes token is gone.
    const left = (refused: number) => ({
      ...before,
      writes: before.writes - refused,
    });

    expect(await refusal(put(person, "one-more"))).toMatchObject({
      code: "YOUR_LIMIT",
    });
    expect(await spent(t, person.id)).toEqual(left(1));
    expect(await refusal(put(person, "s0", "x".repeat(257)))).toMatchObject({
      code: "TOO_LONG",
    });
    expect(await spent(t, person.id)).toEqual(left(2));
    // Refused by the component's own `put`, after every check has passed.
    const hint = { text: "h".repeat(65) };
    expect(await refusal(put(person, "s0", "v", hint))).toMatchObject({
      code: "invalid_argument",
    });
    expect(await spent(t, person.id)).toEqual(left(3));
  });

  test("a burst of refused puts reaches TOO_FAST", async () => {
    vi.useFakeTimers();
    const { t } = setup();
    const person = await signUp(t);
    const tooLong = () => refusal(put(person, "a", "x".repeat(257)));

    for (let i = 0; i < 10; i++) {
      expect(await tooLong()).toMatchObject({ code: "TOO_LONG" });
    }
    expect(await tooLong()).toEqual({
      code: "TOO_FAST",
      message: "Slow down a little, then try again.",
    });

    const other = await signUp(t);
    await put(other, "a");
    expect(await list(other)).toHaveLength(1);
  });

  test("a refused put creates no group", async () => {
    const { t } = setup();
    const person = await signUp(t);

    expect(await refusal(put(person, "a", "x".repeat(257)))).toMatchObject({
      code: "TOO_LONG",
    });

    const group = `user:${person.id}`;
    expect(await t.run((ctx) => secrets.sealed(ctx, { group }))).toBeNull();
    expect(await person.as.query(api.activity.myActivity, {})).toEqual([]);
  });

  test("the refused-put and deleteAll loop is bounded", async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 24, 12) });
    const { t } = setup();
    const person = await signUp(t);
    const events = async () =>
      (await t.run((ctx) => secrets.events(ctx, { limit: 200 }))).page;
    const clear = () => person.as.mutation(api.secrets.deleteAll, {});
    // Each cycle takes two writes tokens, which refill at one every 3 s.
    const pause = () => vi.advanceTimersByTime(6000);

    for (let i = 0; i < 10; i++) {
      expect(await refusal(put(person, "a", "x".repeat(257)))).toMatchObject({
        code: "TOO_LONG",
      });
      await clear();
      pause();
    }
    expect(await events()).toEqual([]);

    for (let i = 0; i < 20; i++) {
      await put(person, "a");
      await clear();
      pause();
    }
    expect(await refusal(put(person, "a"))).toEqual({
      code: "YOUR_DAILY_LIMIT",
      message: "You've started over too many times today. Try again tomorrow.",
    });
    // group_created, put and group_deleted for each of the 20.
    expect(await events()).toHaveLength(60);
  });

  test("concurrent first puts make one group and each spend a new-group token", async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 24, 12) });
    const { t } = setup();
    const person = await signUp(t);
    const newGroups = async () =>
      (
        await t.run((ctx) =>
          rateLimiter.getValue(ctx, "groupsPerPerson", { key: person.id }),
        )
      ).value;
    const before = await newGroups();

    // Every put's `admitPut` commits before any of them has made the group,
    // so each sees none and takes a token. R22: the over-count is kept.
    await Promise.all(
      Array.from({ length: 5 }, (_, i) => put(person, `s${i}`)),
    );

    expect(await list(person)).toHaveLength(5);
    expect(await person.as.query(api.stored.storedRecords, {})).not.toBeNull();
    const events = await person.as.query(api.activity.myActivity, {});
    expect(events.filter((e) => e.kind === "group_created")).toHaveLength(1);
    expect(before - (await newGroups())).toBe(5);
  });

  test("a spent daily allowance refuses puts", async () => {
    vi.useFakeTimers();
    const { t } = setup();
    const person = await signUp(t);
    await t.run((ctx) =>
      rateLimiter.limit(ctx, "putsPerPerson", { key: person.id, count: 100 }),
    );
    expect(await refusal(put(person, "openai-key"))).toEqual({
      code: "YOUR_DAILY_LIMIT",
      message: "You've used this session's puts for today.",
    });

    const other = await signUp(t);
    await t.run((ctx) => rateLimiter.limit(ctx, "putsDaily", { count: 5000 }));
    expect(await refusal(put(other, "openai-key"))).toMatchObject({
      code: "DAILY_LIMIT",
    });
    expect(await list(other)).toEqual([]);
  });

  test("a first put refused on the daily puts limit makes no group", async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 24, 12) });
    const { t } = setup();
    const person = await signUp(t);
    await put(person, "a");
    await person.as.mutation(api.secrets.deleteAll, {});
    const state = () =>
      t.run(async (ctx) => ({
        events: (await secrets.events(ctx, { limit: 200 })).page,
        newGroups: (
          await rateLimiter.getValue(ctx, "groupsPerPerson", { key: person.id })
        ).value,
      }));
    const before = await state();
    const refusedWithNoGroup = async (code: string, message: string) => {
      expect(await refusal(put(person, "a"))).toEqual({ code, message });
      expect(await person.as.query(api.stored.storedRecords, {})).toBeNull();
      expect(await state()).toEqual(before);
    };

    await t.run((ctx) =>
      rateLimiter.limit(ctx, "putsPerPerson", { key: person.id, count: 99 }),
    );
    await refusedWithNoGroup(
      "YOUR_DAILY_LIMIT",
      "You've used this session's puts for today.",
    );

    await t.run(async (ctx) => {
      await rateLimiter.reset(ctx, "putsPerPerson", { key: person.id });
      // One put of the 5,000 is already spent.
      await rateLimiter.limit(ctx, "putsDaily", { count: 4999 });
    });
    await refusedWithNoGroup(
      "DAILY_LIMIT",
      "The demo's daily limit is reached. Try again tomorrow.",
    );
  });

  test("a value over 256 bytes is refused", async () => {
    const { t } = setup();
    const person = await signUp(t);
    const tooLong = {
      code: "TOO_LONG",
      message: "Values in this demo are at most 256 bytes.",
    };

    expect(await refusal(put(person, "a", "x".repeat(257)))).toEqual(tooLong);
    // 129 characters, 258 bytes.
    expect(await refusal(put(person, "a", "é".repeat(129)))).toEqual(tooLong);
    expect(await list(person)).toEqual([]);

    await put(person, "a", "x".repeat(256));
    await put(person, "b", "é".repeat(128));
    expect(await list(person)).toHaveLength(2);
  });

  test("a name with an invisible character surfaces invalid_argument", async () => {
    const { t } = setup();
    const person = await signUp(t);

    const data = (await refusal(put(person, "openai\u200bkey"))) as object;

    expect(data).toMatchObject({
      code: "invalid_argument",
      message: expect.any(String),
    });
    for (const field of Object.keys(data)) {
      expect(["code", "message", "keyring", "group", "name"]).toContain(field);
    }
  });

  test("a second person sees an empty list", async () => {
    const { t } = setup();
    const a = await signUp(t);
    const b = await signUp(t);
    await put(a, "openai-key");

    expect(await list(b)).toEqual([]);
    expect(
      await b.as.mutation(api.secrets.deleteSecret, { name: "openai-key" }),
    ).toBe(false);
    expect(await b.as.mutation(api.secrets.deleteAll, {})).toBe(false);
    expect(await list(a)).toHaveLength(1);
  });

  test("delete removes one secret", async () => {
    const { t } = setup();
    const person = await signUp(t);
    await put(person, "a");
    await put(person, "b");

    expect(
      await person.as.mutation(api.secrets.deleteSecret, { name: "a" }),
    ).toBe(true);
    expect((await list(person)).map((s) => s.name)).toEqual(["b"]);
  });

  test("deleteAll removes the group", async () => {
    const { t } = setup();
    const person = await signUp(t);
    await put(person, "openai-key");
    const sealed = () =>
      t.run((ctx) => secrets.sealed(ctx, { group: `user:${person.id}` }));
    expect(await sealed()).not.toBeNull();

    expect(await person.as.mutation(api.secrets.deleteAll, {})).toBe(true);

    expect(await sealed()).toBeNull();
    expect(await list(person)).toEqual([]);
  });

  test("signed out is refused and creates nothing", async () => {
    const { t } = setup();
    const signedOut = { code: "UNAUTHENTICATED" };
    const name = "openai-key";

    for (const call of [
      t.action(api.secrets.putSecret, { name, value: "v", hint: "none" }),
      t.query(api.secrets.listSecrets, {}),
      t.mutation(api.secrets.deleteSecret, { name }),
      t.mutation(api.secrets.deleteAll, {}),
    ]) {
      expect(await refusal(call)).toMatchObject(signedOut);
    }
    const { page } = await t.run((ctx) => secrets.events(ctx, {}));
    expect(page).toEqual([]);
  });

  test("a put racing its own erasure leaves no group", async () => {
    vi.useFakeTimers();
    const { t } = setup();
    const person = await signUp(t);
    const group = `user:${person.id}`;
    // Old enough for retention, which runs after the action has checked the
    // person and before it makes the group.
    await t.run((ctx) =>
      ctx.db.patch("users", person.id, {
        createdAt: Date.now() - RETENTION_MS - 1,
      }),
    );
    const createGroup = secrets.createGroup.bind(secrets);
    const spy = vi
      .spyOn(secrets, "createGroup")
      .mockImplementationOnce(async (ctx, args) => {
        await t.mutation(internal.retention.run, {});
        const made = await createGroup(ctx, args);
        expect(made.created).toBe(true);
        return made;
      });

    expect(await refusal(put(person, "openai-key"))).toMatchObject({
      code: "UNAUTHENTICATED",
    });

    expect(spy).toHaveBeenCalledOnce();
    expect(await t.run((ctx) => secrets.sealed(ctx, { group }))).toBeNull();
    await drain(t);
  });

  test("a first put the component refuses keeps the group", async () => {
    const { t } = setup();
    const person = await signUp(t);

    expect(await refusal(put(person, "openai\u200bkey"))).toMatchObject({
      code: "invalid_argument",
    });

    // Only an erased person's group is deleted: another put by the same
    // person may own this one.
    const group = `user:${person.id}`;
    expect(await t.run((ctx) => secrets.sealed(ctx, { group }))).not.toBeNull();
  });

  test("a mutation put into a missing group surfaces wrong_context", async () => {
    const { t } = setup();
    const person = await signUp(t);

    expect(
      await refusal(
        person.as.mutation(internal.secrets.putChecked, {
          name: "openai-key",
          value: "demo-value",
          hint: "none",
        }),
      ),
    ).toMatchObject({ code: "wrong_context" });
  });
});
