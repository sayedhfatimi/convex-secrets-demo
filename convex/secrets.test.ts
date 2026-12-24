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
    const { t } = setup();
    const person = await signUp(t);
    // Half full with a full bucket, so the cap is what stops the burst.
    await fill(t, person, 5);

    const results = await Promise.allSettled(
      Array.from({ length: 15 }, (_, i) => put(person, `burst-${i}`)),
    );

    expect(await list(person)).toHaveLength(10);
    const refused = results.flatMap((r) =>
      r.status === "rejected" ? [r.reason.data.code] : [],
    );
    expect(refused).toEqual(Array(10).fill("YOUR_LIMIT"));
  });

  test("a refused put spends no limit", async () => {
    vi.useFakeTimers();
    const { t } = setup();
    const person = await signUp(t);
    await fill(t, person, 9);
    await put(person, "s9");
    const before = await spent(t, person.id);

    expect(await refusal(put(person, "one-more"))).toMatchObject({
      code: "YOUR_LIMIT",
    });
    expect(await refusal(put(person, "s0", "x".repeat(257)))).toMatchObject({
      code: "TOO_LONG",
    });
    // Refused by the component's own `put`, after every check has passed.
    const hint = { text: "h".repeat(65) };
    expect(await refusal(put(person, "s0", "v", hint))).toMatchObject({
      code: "invalid_argument",
    });

    expect(await spent(t, person.id)).toEqual(before);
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

  test("a refused first put of a signed-in person keeps the group", async () => {
    const { t } = setup();
    const person = await signUp(t);

    expect(await refusal(put(person, "a", "x".repeat(257)))).toMatchObject({
      code: "TOO_LONG",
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
