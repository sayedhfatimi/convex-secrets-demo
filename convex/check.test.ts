/// <reference types="vite/client" />
import { afterEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { type Person, put, refusal, setup, signUp } from "./test.setup";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const run = (person: Person) => person.as.action(api.check.runCheck, {});

describe("readiness check", () => {
  test("check reports the demo keyring ready", async () => {
    const { t } = setup();
    const person = await signUp(t);
    await put(person, "openai-key");

    const report = await run(person);

    expect(report).toStrictEqual([
      {
        keyring: "demo",
        kind: "env",
        ok: true,
        steps: ["keks present", "versions", "round trip", "groups"].map(
          (step) => expect.objectContaining({ step, ok: true }),
        ),
        versions: [1],
        groupsNeedingMissingVersions: 0,
      },
    ]);
  });

  test("check is limited globally", async () => {
    vi.useFakeTimers();
    const { t } = setup();
    const a = await signUp(t);
    const b = await signUp(t);

    await run(a);
    expect(await refusal(run(b))).toEqual({
      code: "BUSY",
      message: "The demo is busy, try again in a moment.",
    });

    vi.advanceTimersByTime(11_000);
    expect((await run(b))[0]).toMatchObject({ ok: true });
  });

  test("check is refused when signed out", async () => {
    const { t } = setup();
    expect(await refusal(t.action(api.check.runCheck, {}))).toMatchObject({
      code: "UNAUTHENTICATED",
    });
  });
});
