// A hand-run smoke test on the local backend (`bun run dev:backend` first,
// with SECRETS_KEKS set on it): the demo's public functions end to end over
// HTTP, as the page drives them, through the real `app.env.SECRETS_KEKS`
// binding. Exits non-zero on any mismatch. Not part of `check` or CI.
//
//   bun run smoke
//
// In order: sign up, put, check a right and a wrong guess, rotate the data
// key, release and open, the readiness check, activity. A second run within 10
// seconds is refused at the check (BUSY): the global `checkNow` bucket.
import { readFileSync } from "node:fs";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api";

function convexUrl(): string {
  if (process.env.VITE_CONVEX_URL) return process.env.VITE_CONVEX_URL;
  const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
  const url = /^VITE_CONVEX_URL=(.+)$/m.exec(env)?.[1]?.trim();
  if (!url) throw new Error("no VITE_CONVEX_URL in .env.local");
  return url;
}

let failures = 0;
function check(what: string, ok: boolean, detail?: unknown): void {
  if (!ok) failures += 1;
  const extra = detail === undefined ? "" : ` ${JSON.stringify(detail)}`;
  console.log(`${ok ? "PASS" : "FAIL"}  ${what}${ok ? "" : extra}`);
}

function random(n: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(
    bytes,
    (b) => "abcdefghijklmnopqrstuvwxyz234567"[b % 32],
  ).join("");
}

async function main() {
  const client = new ConvexHttpClient(convexUrl());
  const signedUp = await client.mutation(api.auth.signUpWithUsernamePassword, {
    username: `smoke-${random(12)}`,
    password: random(32),
  });
  if (signedUp.status !== "complete") throw new Error("sign-up failed");
  client.setAuth(signedUp.tokens.accessToken);
  // Access tokens are short-lived: refresh the session every minute, as the
  // page's Convex Auth client does on its own.
  let refreshToken = signedUp.tokens.refreshToken;
  let refreshedAt = Date.now();
  const fresh = async () => {
    if (Date.now() - refreshedAt < 60_000) return;
    const r = await client.mutation(api.auth.refreshSession, { refreshToken });
    if (r.kind !== "rotated") throw new Error(`refresh: ${r.kind}`);
    client.setAuth(r.tokens.accessToken);
    refreshToken = r.tokens.refreshToken;
    refreshedAt = Date.now();
  };
  const q: typeof client.query = async (ref, ...args) => {
    await fresh();
    return await client.query(ref, ...args);
  };
  const m: typeof client.mutation = async (ref, ...args) => {
    await fresh();
    return await client.mutation(ref, ...args);
  };
  const a: typeof client.action = async (ref, ...args) => {
    await fresh();
    return await client.action(ref, ...args);
  };

  const me = await q(api.users.me, {});
  check(
    "sign-up gives a signed-in person",
    me?.id === signedUp.tokens.userId,
    me,
  );
  check(
    "their account is new",
    me !== null && Date.now() - me.createdAt < 60_000,
    me?.createdAt,
  );

  // Put and list.
  const name = "openai-key";
  const value = `demo-${random(24)}`;
  await a(api.secrets.putSecret, { name, value, hint: "last4" });
  const listed = await q(api.secrets.listSecrets, {});
  check(
    "a put secret is listed with its hint and no value",
    listed.length === 1 &&
      listed[0]?.name === name &&
      listed[0]?.hint === `••••${value.slice(-4)}` &&
      !JSON.stringify(listed).includes(value),
    listed,
  );

  // Use it on the server.
  const right = await m(api.use.checkValue, { name, guess: value });
  check("checkValue matches the right guess", right.match, right);
  const wrong = await m(api.use.checkValue, { name, guess: `${value}x` });
  check("checkValue doesn't match a wrong guess", !wrong.match, wrong);

  // Rotate the data key.
  const before = await q(api.stored.storedRecords, {});
  const rotated = await a(api.rotate.rotateMyKey, {});
  const after = await q(api.stored.storedRecords, {});
  check(
    "rotateMyKey raises the group's dekVersion",
    before !== null && rotated.dekVersion === before.dekVersion + 1,
    [before?.dekVersion, rotated.dekVersion],
  );
  check(
    "the ciphertext changed and still matches",
    after?.secrets[0]?.ciphertext !== before?.secrets[0]?.ciphertext &&
      (await m(api.use.checkValue, { name, guess: value })).match,
  );

  // Release and open.
  const opened = await a(api.release.releaseAndOpen, {});
  check(
    "releaseAndOpen opens the secret and it matches",
    opened.length === 1 &&
      opened[0]?.name === name &&
      opened[0]?.opened &&
      opened[0]?.matches &&
      !JSON.stringify(opened).includes(value),
    opened,
  );

  // Readiness check.
  const report = await a(api.check.runCheck, {});
  check(
    "runCheck reports the demo keyring ok",
    report[0]?.keyring === "demo" && report[0]?.ok === true,
    report,
  );

  // Activity.
  const activity = await q(api.activity.myActivity, {});
  check(
    "myActivity shows key_released with purpose demo",
    activity.some((e) => e.kind === "key_released" && e.purpose === "demo"),
    activity,
  );
  console.log(`info  activity: ${activity.map((e) => e.kind).join(" ")}`);

  console.log(
    failures === 0 ? "\nsmoke: all passed" : `\nsmoke: ${failures} failed`,
  );
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
