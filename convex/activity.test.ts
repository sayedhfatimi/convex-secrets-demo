/// <reference types="vite/client" />
import { afterEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { type Person, put, refusal, setup, signUp } from "./test.setup";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const events = (person: Person) => person.as.query(api.activity.myActivity, {});

describe("activity", () => {
  test("activity shows only the caller's group", async () => {
    const { t } = setup();
    const a = await signUp(t);
    const b = await signUp(t);
    await put(a, "openai-key");
    await put(b, "stripe-key");
    // Global, with no group: nobody's activity.
    await a.as.action(api.check.runCheck, {});

    expect(await events(a)).toStrictEqual([
      { at: expect.any(Number), kind: "put", name: "openai-key" },
      { at: expect.any(Number), kind: "group_created" },
    ]);
    expect(JSON.stringify(await events(b))).not.toContain("openai-key");
  });

  test("activity is refused when signed out", async () => {
    const { t } = setup();
    expect(await refusal(t.query(api.activity.myActivity, {}))).toMatchObject({
      code: "UNAUTHENTICATED",
    });
  });
});
