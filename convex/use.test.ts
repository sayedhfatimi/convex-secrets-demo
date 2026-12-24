/// <reference types="vite/client" />
import { ConvexError } from "convex/values";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { setup, signUp } from "./test.setup";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

type Person = Awaited<ReturnType<typeof signUp>>;

const put = (person: Person, name: string, value = "demo-value") =>
  person.as.action(api.secrets.putSecret, { name, value, hint: "none" });

const check = (person: Person, name: string, guess: string) =>
  person.as.mutation(api.use.checkValue, { name, guess });

/** The `ConvexError` data a call is refused with. */
async function refusal(call: Promise<unknown>): Promise<unknown> {
  const error = await call.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ConvexError);
  return (error as ConvexError<Record<string, string>>).data;
}

describe("use it", () => {
  test("check answers only match or no match", async () => {
    const { t } = setup();
    const person = await signUp(t);
    // Multi-byte, so the comparison is over UTF-8 bytes.
    const value = "demo-é-abc";
    await put(person, "openai-key", value);

    expect(await check(person, "openai-key", value)).toStrictEqual({
      match: true,
    });
    for (const guess of [
      "",
      "demo-é-abd",
      "demo-é-ab",
      `${value}x`,
      `${value}\0`,
    ]) {
      expect(await check(person, "openai-key", guess), guess).toStrictEqual({
        match: false,
      });
    }
    expect(await refusal(check(person, "stripe-key", value))).toMatchObject({
      code: "not_found",
    });
  });

  test("another person's name is not_found", async () => {
    const { t } = setup();
    const a = await signUp(t);
    const b = await signUp(t);
    await put(a, "openai-key");

    expect(await refusal(check(b, "openai-key", "demo-value"))).toMatchObject({
      code: "not_found",
    });
  });
});
