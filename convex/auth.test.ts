/// <reference types="vite/client" />
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, components } from "./_generated/api";
import { rateLimiter } from "./limits";
import { type Demo, setup, signUp } from "./test.setup";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const DAY = 86_400_000;

const signUpDaily = (t: Demo) =>
  t.run((ctx) =>
    ctx.runQuery(components.rateLimiter.lib.getValue, {
      name: "signUpDaily",
      config: { kind: "fixed window", rate: 1000, period: DAY, start: 0 },
    }),
  );

const users = (t: Demo) => t.run((ctx) => ctx.db.query("users").collect());

const attempt = (t: Demo, username: string) =>
  t.mutation(api.auth.signUpWithUsernamePassword, {
    username,
    password: "a-long-enough-password-0123456789",
  });

describe("sign-up", () => {
  test("sign-up creates a user", async () => {
    const { t } = setup();
    const { id, as } = await signUp(t);
    const me = await as.query(api.users.me, {});
    expect(me?.id).toBe(id);
    expect(await users(t)).toHaveLength(1);
  });

  test("sign-up is limited globally", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-24T12:00:00Z"));
    const { t } = setup();
    for (let i = 0; i < 10; i++) await signUp(t);
    await expect(attempt(t, "p-pastburstcapacity")).rejects.toMatchObject({
      data: { code: "BUSY" },
    });
    // The burst bucket refills; the day's budget, once spent, does not.
    vi.advanceTimersByTime(30_000);
    await t.run((ctx) => rateLimiter.limit(ctx, "signUpDaily", { count: 990 }));
    await expect(attempt(t, "p-pastdailybudget0")).rejects.toMatchObject({
      data: { code: "DAILY_LIMIT" },
    });
    expect(await users(t)).toHaveLength(10);
  });

  test("a refused call spends no shared budget", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-24T12:00:00Z"));
    const { t } = setup();
    for (let i = 0; i < 10; i++) await signUp(t);
    const before = await signUpDaily(t);
    await expect(attempt(t, "p-refusedburstacct")).rejects.toMatchObject({
      data: { code: "BUSY" },
    });
    expect((await signUpDaily(t)).value).toBe(before.value);
    expect(await users(t)).toHaveLength(10);
  });

  test("only sign-up is exported", async () => {
    const modules = import.meta.glob("./auth.ts");
    const loaded = (await modules["./auth.ts"]?.()) as Record<string, unknown>;
    expect(Object.keys(loaded).sort()).toEqual(
      [
        "isAuthenticated",
        "refreshSession",
        "signOut",
        "signUpWithUsernamePassword",
      ].sort(),
    );
  });
});
