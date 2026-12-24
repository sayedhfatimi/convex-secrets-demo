/// <reference types="vite/client" />
import type {
  ReleasedKey,
  SealedGroup,
} from "@sayedhfatimi/convex-secrets/envelope";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { rateLimiter } from "./limits";
import { releaseAndPair } from "./release";
import { type Person, put, refusal, setup, signUp } from "./test.setup";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const release = (person: Person) =>
  person.as.action(api.release.releaseAndOpen, {});

const events = (person: Person) => person.as.query(api.activity.myActivity, {});

/** Fakes of `releaseKey` (one version a call) and of `sealed`. */
function fakes(versions: number[], sealedVersion: number) {
  const releaseKey = vi.fn(
    async (): Promise<ReleasedKey> => ({
      dek: "",
      dekVersion: versions.shift() as number,
      formatVersion: 1,
    }),
  );
  const sealed: SealedGroup = {
    group: "user:x",
    formatVersion: 1,
    dekVersion: sealedVersion,
    secrets: [{ name: "a", ciphertext: "", updatedAt: 0 }],
  };
  return { releaseKey, sealed, read: async () => sealed };
}

describe("release and open", () => {
  test("release answers no key and no value", async () => {
    const { t } = setup();
    const person = await signUp(t);
    const values = ["demo-abcdefghijklmnopqrstuvwx", "demo-é-second"];
    await put(person, "openai-key", values[0]);
    await put(person, "stripe-key", values[1]);

    const result = await release(person);

    expect(result).toStrictEqual([
      { name: "openai-key", opened: true, matches: true },
      { name: "stripe-key", opened: true, matches: true },
    ]);
    const json = JSON.stringify(result);
    for (const value of values) expect(json).not.toContain(value);
    // Nothing shaped like a data key: base64 of 32 bytes.
    expect(json).not.toMatch(/[A-Za-z0-9+/]{43}=/);
  });

  test("a rotation between release and sealed releases once more", async () => {
    const once = fakes([1, 2], 2);
    expect(await releaseAndPair(once.releaseKey, once.read)).toEqual({
      key: { dek: "", dekVersion: 2, formatVersion: 1 },
      sealed: once.sealed,
    });
    expect(once.releaseKey).toHaveBeenCalledTimes(2);

    const twice = fakes([1, 1], 2);
    expect(
      await refusal(releaseAndPair(twice.releaseKey, twice.read)),
    ).toMatchObject({ code: "ROTATING" });
    expect(twice.releaseKey).toHaveBeenCalledTimes(2);

    const settled = fakes([2], 2);
    await releaseAndPair(settled.releaseKey, settled.read);
    expect(settled.releaseKey).toHaveBeenCalledTimes(1);
  });

  test("nothing to open after admission is no pair", async () => {
    const { releaseKey, sealed } = fakes([1], 1);
    expect(await releaseAndPair(releaseKey, async () => null)).toBeNull();
    expect(
      await releaseAndPair(releaseKey.mockClear(), async () => ({
        ...sealed,
        secrets: [],
      })),
    ).toBeNull();
  });

  test("an empty group is refused before any release", async () => {
    const { t } = setup();
    const person = await signUp(t);
    const noSecrets = {
      code: "NO_SECRETS",
      message: "Put a secret first.",
    };
    // No group yet, then a group with nothing left in it.
    expect(await refusal(release(person))).toEqual(noSecrets);
    await put(person, "openai-key");
    await person.as.mutation(api.secrets.deleteSecret, { name: "openai-key" });
    expect(await refusal(release(person))).toEqual(noSecrets);

    const kinds = (await events(person)).map((e) => e.kind);
    expect(kinds).toContain("put");
    expect(kinds).not.toContain("key_released");
  });

  test("release records key_released", async () => {
    const { t } = setup();
    const person = await signUp(t);
    await put(person, "openai-key");

    await release(person);

    expect((await events(person))[0]).toStrictEqual({
      at: expect.any(Number),
      kind: "key_released",
      purpose: "demo",
    });
  });

  test("releases are limited per person each day", async () => {
    vi.useFakeTimers();
    const { t } = setup();
    const person = await signUp(t);
    await put(person, "openai-key");
    await t.run(async (ctx) => {
      await rateLimiter.limit(ctx, "releasesPerPerson", {
        key: person.id,
        count: 20,
      });
    });

    expect(await refusal(release(person))).toEqual({
      code: "YOUR_DAILY_LIMIT",
      message: "You've used this session's releases for today.",
    });
  });

  test("release is refused when signed out", async () => {
    const { t } = setup();
    expect(
      await refusal(t.action(api.release.releaseAndOpen, {})),
    ).toMatchObject({ code: "UNAUTHENTICATED" });
  });
});
