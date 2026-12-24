// A hand-run smoke test on the local backend (`bun run dev:backend` first,
// with SECRETS_KEKS set on it): the demo's public functions end to end over
// HTTP, as the page drives them, through the real `app.env.SECRETS_KEKS`
// binding. Exits non-zero on any mismatch. Not part of `check` or CI.
//
//   bun run smoke
//
// TODO (Task 5 extends this as the public functions land):
//   - put: `api.secrets.putSecret` stores a secret; `api.secrets.listSecrets`
//     lists its name and hint, never a value;
//   - use: `api.use.checkValue` answers match for the right guess, no match
//     for a wrong one;
//   - rotate: `api.rotate.rotateMyKey` raises the group's `dekVersion`, every
//     stored ciphertext changes, and `checkValue` still matches;
//   - release: `api.release.releaseAndOpen` answers each name as opened and
//     equal to a fresh server-side read, with a `key_released` event;
//   - check: `api.check.runCheck` reports the `demo` keyring ok.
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

  console.log(
    failures === 0 ? "\nsmoke: all passed" : `\nsmoke: ${failures} failed`,
  );
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
