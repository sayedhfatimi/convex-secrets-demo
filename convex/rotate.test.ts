/// <reference types="vite/client" />
import { ConvexError } from "convex/values";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { rateLimiter } from "./limits";
import { type Demo, setup, signUp } from "./test.setup";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

type Person = Awaited<ReturnType<typeof signUp>>;

const put = (person: Person, name: string, value = "demo-value") =>
  person.as.action(api.secrets.putSecret, { name, value, hint: "none" });

const check = (person: Person, name: string, guess: string) =>
  person.as.mutation(api.use.checkValue, { name, guess });

/** The person's ciphertexts, by name. */
async function ciphertexts(person: Person): Promise<Record<string, string>> {
  const stored = await person.as.query(api.stored.storedRecords, {});
  return Object.fromEntries(
    (stored?.secrets ?? []).map((s) => [s.name, s.ciphertext]),
  );
}

/** The `ConvexError` data a call is refused with. */
async function refusal(call: Promise<unknown>): Promise<unknown> {
  const error = await call.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ConvexError);
  return (error as ConvexError<Record<string, string>>).data;
}

const rotate = (person: Person) => person.as.action(api.rotate.rotateMyKey, {});

/** What is left of every limit a rotation takes. */
const spent = (t: Demo, person: Id<"users">) =>
  t.run(async (ctx) => ({
    writes: (await rateLimiter.getValue(ctx, "writes", { key: person })).value,
    rotations: (
      await rateLimiter.getValue(ctx, "rotationsPerPerson", { key: person })
    ).value,
  }));

describe("rotate", () => {
  test("rotation bumps dekVersion and changes every ciphertext, values still match", async () => {
    const { t } = setup();
    const person = await signUp(t);
    await put(person, "openai-key", "demo-one");
    await put(person, "stripe-key", "demo-two");
    const before = await ciphertexts(person);

    expect(await rotate(person)).toStrictEqual({ dekVersion: 2 });

    const after = await ciphertexts(person);
    expect(Object.keys(after).sort()).toEqual(["openai-key", "stripe-key"]);
    for (const name of Object.keys(after)) {
      expect(after[name], name).not.toBe(before[name]);
    }
    expect(await check(person, "openai-key", "demo-one")).toEqual({
      match: true,
    });
    expect(await check(person, "stripe-key", "demo-two")).toEqual({
      match: true,
    });
  });

  test("rotate is refused before the first put", async () => {
    const { t } = setup();
    const person = await signUp(t);

    expect(await refusal(rotate(person))).toEqual({
      code: "NO_SECRETS",
      message: "Put a secret first.",
    });
  });

  test("a refused admission spends no limit", async () => {
    vi.useFakeTimers();
    const { t } = setup();
    const person = await signUp(t);
    const before = await spent(t, person.id);

    expect(await refusal(rotate(person))).toMatchObject({ code: "NO_SECRETS" });

    expect(await spent(t, person.id)).toEqual(before);
  });

  test("a spent daily allowance refuses rotations", async () => {
    vi.useFakeTimers();
    const { t } = setup();
    const person = await signUp(t);
    await put(person, "openai-key");
    await t.run((ctx) =>
      rateLimiter.limit(ctx, "rotationsPerPerson", {
        key: person.id,
        count: 20,
      }),
    );
    const before = await spent(t, person.id);

    expect(await refusal(rotate(person))).toEqual({
      code: "YOUR_DAILY_LIMIT",
      message: "You've used this session's rotations for today.",
    });

    expect(await spent(t, person.id)).toEqual(before);
  });

  test("signed out is refused", async () => {
    const { t } = setup();
    for (const call of [
      t.action(api.rotate.rotateMyKey, {}),
      t.query(api.stored.storedRecords, {}),
      t.mutation(api.use.checkValue, { name: "openai-key", guess: "v" }),
    ]) {
      expect(await refusal(call)).toMatchObject({ code: "UNAUTHENTICATED" });
    }
  });
});
