/// <reference types="vite/client" />

import { registerPassword } from "@convex-dev/auth/components/password/test";
import { registerUsername } from "@convex-dev/auth/components/username/test";
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { register as registerRateLimiter } from "@convex-dev/rate-limiter/test";
import { register as registerSecrets } from "@sayedhfatimi/convex-secrets/test";
import { ConvexError } from "convex/values";
import { convexTest } from "convex-test";
import { expect, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

export const modules = import.meta.glob("./**/*.ts");

const backend = () => convexTest(schema, modules);
export type Demo = ReturnType<typeof backend>;

/** A fresh `SECRETS_KEKS` for the `demo` keyring: version 1, 32 random bytes. */
export function newKeks(): string {
  const key = crypto.getRandomValues(new Uint8Array(32));
  return `demo:1:${btoa(String.fromCharCode(...key))}`;
}

/**
 * A convex-test backend with every mounted component registered, and a
 * fresh `SECRETS_KEKS` stubbed (undo with `vi.unstubAllEnvs()`).
 */
export function setup(): { t: Demo } {
  const t = backend();
  registerCore(t);
  registerUsername(t);
  registerPassword(t);
  registerSecrets(t);
  registerRateLimiter(t);
  vi.stubEnv("SECRETS_KEKS", newKeks());
  return { t };
}

function randomString(n: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(
    bytes,
    (b) => "abcdefghijklmnopqrstuvwxyz234567"[b % 32],
  ).join("");
}

/** Sign up for real through Convex Auth; returns the user id and a caller. */
export async function signUp(t: Demo) {
  const result = await t.mutation(api.auth.signUpWithUsernamePassword, {
    username: `p-${randomString(16)}`,
    password: randomString(32),
  });
  if (result.status !== "complete") {
    throw new Error(`sign-up failed: ${JSON.stringify(result)}`);
  }
  const id = result.tokens.userId as Id<"users">;
  const as = t.withIdentity(sessionIdentity(result.tokens));
  return { id, as, tokens: result.tokens };
}

/**
 * Runs every scheduled function to the end, the components' included.
 * Needs `vi.useFakeTimers()`.
 */
export async function drain(t: Demo): Promise<void> {
  await t.finishAllScheduledFunctions(vi.runAllTimers);
}

export type Person = Awaited<ReturnType<typeof signUp>>;

export const put = (
  person: Person,
  name: string,
  value = "demo-value",
  hint: "none" | "last4" | "first8" | { text: string } = "none",
) => person.as.action(api.secrets.putSecret, { name, value, hint });

/** The person's ciphertexts, by name. */
export async function ciphertexts(
  person: Person,
): Promise<Record<string, string>> {
  const stored = await person.as.query(api.stored.storedRecords, {});
  return Object.fromEntries(
    (stored?.secrets ?? []).map((s) => [s.name, s.ciphertext]),
  );
}

/** The `ConvexError` data a call is refused with. */
export async function refusal(call: Promise<unknown>): Promise<unknown> {
  const error = await call.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ConvexError);
  return (error as ConvexError<Record<string, string>>).data;
}
