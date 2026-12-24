/// <reference types="vite/client" />
import { SecretsError } from "@sayedhfatimi/convex-secrets";
import { ConvexError, v } from "convex/values";
import { afterEach, describe, expect, test, vi } from "vitest";
import { query } from "./_generated/server";
import { refuse, surface } from "./errors";
import { requirePerson, throttle } from "./guard";
import { setup, signUp } from "./test.setup";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

/** What `surface` re-throws when its handler throws `error`. */
async function surfaced(error: unknown): Promise<unknown> {
  const handler = surface(async (_ctx: null) => {
    throw error;
  });
  return await handler(null).then(
    () => undefined,
    (e: unknown) => e,
  );
}

describe("the caller guard", () => {
  test("requirePerson derives the group from the caller", async () => {
    const { t } = setup();
    const a = await signUp(t);
    const b = await signUp(t);
    expect(await a.as.run((ctx) => requirePerson(ctx))).toEqual({
      userId: a.id,
      group: `user:${a.id}`,
    });
    expect(await b.as.run((ctx) => requirePerson(ctx))).toEqual({
      userId: b.id,
      group: `user:${b.id}`,
    });
  });

  test("signed out is refused", async () => {
    const { t } = setup();
    await expect(t.run((ctx) => requirePerson(ctx))).rejects.toMatchObject({
      data: { code: "UNAUTHENTICATED" },
    });
    const { id, as } = await signUp(t);
    await t.run((ctx) => ctx.db.delete(id));
    await expect(as.run((ctx) => requirePerson(ctx))).rejects.toMatchObject({
      data: { code: "UNAUTHENTICATED" },
    });
  });

  test("writes are limited per person", async () => {
    vi.useFakeTimers();
    const { t } = setup();
    const a = await signUp(t);
    const b = await signUp(t);
    for (let i = 0; i < 10; i++) await t.run((ctx) => throttle(ctx, a.id));
    await expect(t.run((ctx) => throttle(ctx, a.id))).rejects.toMatchObject({
      data: { code: "TOO_FAST" },
    });
    await t.run((ctx) => throttle(ctx, b.id));
  });
});

describe("surface", () => {
  test("surface re-throws a SecretsError as ConvexError data", async () => {
    const error = await surfaced(
      new SecretsError("not_found", "no such secret", {
        tenant: "a-tenant",
        group: "user:abc",
        secretName: "openai-key",
        causes: ["a cause"],
      }),
    );
    expect(error).toBeInstanceOf(ConvexError);
    expect((error as ConvexError<Record<string, string>>).data).toStrictEqual({
      code: "not_found",
      message: "no such secret",
      group: "user:abc",
      name: "openai-key",
    });
    const keyed = await surfaced(
      new SecretsError("key_unavailable", "no key", { keyring: "demo" }),
    );
    expect((keyed as ConvexError<Record<string, string>>).data).toStrictEqual({
      code: "key_unavailable",
      message: "no key",
      keyring: "demo",
    });
  });

  test("surface passes every other error through unchanged", async () => {
    let refusal: unknown;
    try {
      refuse("TOO_FAST", "Slow down.");
    } catch (e) {
      refusal = e;
    }
    expect(await surfaced(refusal)).toBe(refusal);
    const plain = new Error("boom");
    expect(await surfaced(plain)).toBe(plain);
  });

  test("surface returns the handler's result", async () => {
    const handler = surface(async (_ctx: null, { n }: { n: number }) => n + 1);
    expect(await handler(null, { n: 1 })).toBe(2);
  });

  // Checked by `tsc`: an unused `@ts-expect-error` fails the build.
  test("surface never makes unannotated args any", () => {
    const destructured = query({
      args: { name: v.string() },
      returns: v.null(),
      handler: surface(async (_ctx, { name }) => {
        // @ts-expect-error unknown, not any
        const _text: string = name;
        return null;
      }),
    });
    const whole = query({
      args: { name: v.string() },
      returns: v.null(),
      handler: surface(async (_ctx, args) => {
        // @ts-expect-error unknown, not any
        const _text: string = args.name;
        return null;
      }),
    });
    expect([destructured.isPublic, whole.isPublic]).toEqual([true, true]);
  });
});
