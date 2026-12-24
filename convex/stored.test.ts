/// <reference types="vite/client" />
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

/** The person's ciphertexts, by name. */
async function ciphertexts(person: Person): Promise<Record<string, string>> {
  const stored = await person.as.query(api.stored.storedRecords, {});
  return Object.fromEntries(
    (stored?.secrets ?? []).map((s) => [s.name, s.ciphertext]),
  );
}

const records = (person: Person) =>
  person.as.query(api.stored.storedRecords, {});

describe("stored", () => {
  test("null before the first put, then ciphertexts and their byte lengths", async () => {
    const { t } = setup();
    const person = await signUp(t);
    expect(await records(person)).toBeNull();

    const value = "demo-é-abc";
    await put(person, "openai-key", value);

    expect(await records(person)).toStrictEqual({
      dekVersion: 1,
      formatVersion: 1,
      secrets: [
        {
          name: "openai-key",
          ciphertext: expect.any(String),
          // Version byte, 12-byte nonce, the value's bytes, 16-byte tag.
          bytes: new TextEncoder().encode(value).length + 29,
          updatedAt: expect.any(Number),
        },
      ],
    });
    expect(await records(await signUp(t))).toBeNull();
  });

  test("re-putting a value changes its ciphertext", async () => {
    const { t } = setup();
    const person = await signUp(t);
    await put(person, "openai-key", "demo-same");
    const before = await ciphertexts(person);

    await put(person, "openai-key", "demo-same");

    const after = await ciphertexts(person);
    expect(after["openai-key"]).toEqual(expect.any(String));
    expect(after["openai-key"]).not.toBe(before["openai-key"]);
  });
});
