# convex-secrets demo

A live demo of [`@sayedhfatimi/convex-secrets`](https://www.npmjs.com/package/@sayedhfatimi/convex-secrets), a Convex component that stores secrets encrypted with envelope encryption: each value under a data key per group, and each data key wrapped by a key-encryption key from the deployment's environment or by AWS KMS. It lists secrets by name and hint, rotates keys, releases a group's data key to a trusted worker where a keyring allows it, checks that its keyrings are ready and records an event for every change and release.

Try it at [demo.convex-secrets.dev](https://demo.convex-secrets.dev). The component's docs are at [convex-secrets.dev](https://convex-secrets.dev), and its source is on [GitHub](https://github.com/sayedhfatimi/convex-secrets).

**Nothing a visitor does reaches AWS or costs money, and no value or data key reaches a browser.** The demo has one keyring, whose key is in the deployment's environment, and holds no AWS credentials. Values here are meant to be fake: don't paste a real secret.

## What the demo shows

One signed-in visitor works with their own secrets, in one group of their own. Every panel sits beside an excerpt of the demo's own source.

- **Sign in.** One button makes a throwaway account.
- **Your secrets.** Put a secret under a name from a short list or your own, with a fake value made in the browser and a hint (`last4`, `first8`, `none` or your own text). The list shows names, hints and updated times. Delete one, or delete the group with its data key. The component's own errors reach the page with their codes: a name with an invisible character is `invalid_argument`.
- **Use it on the server.** Pick a secret and type a guess: a mutation reads the value with `getOrThrow` and answers only match or no match. The guess isn't stored or logged.
- **What's stored.** Your group's records as `sealed` returns them: each ciphertext in base64 with its length in bytes (the value's UTF-8 bytes plus 29), and the group's `dekVersion` and `formatVersion`.
- **Rotate the data key.** `rotateGroup` makes a new data key and re-encrypts your values: `dekVersion` goes up, every ciphertext changes, and the guess still matches. The keyring's own key is rotated by an operator, so `rotateKek` and its steps are shown as code only.
- **Release and open.** One action releases your group's data key, reads its ciphertexts and opens them with `openSealed` from `@sayedhfatimi/convex-secrets/envelope`. It answers, per name, that it opened and whether it equals the value the component reads now. An empty group is refused before any release, since each one widens exposure; a secret deleted in another tab at that moment can still let one through, which is recorded and opens nothing.
- **Readiness check.** `check` on the `demo` keyring, step by step (`keks present`, `versions`, `round trip`, `groups`), with the versions present and how many groups need a version that is missing. An env keyring's report has no latency: that is KMS only.
- **Activity.** A live list of your group's events, newest first: `put`, `delete`, `group_created`, `group_deleted`, `dek_rotated` and `key_released` with its purpose. `check` events have no group, so they aren't shown.

The page also lists what this demo can't show (AWS KMS keyrings, KEK rotation and moves between keyrings, a worker outside Convex opening released values, tenants beyond "you", and a KMS keyring's `wrong_context` from queries) and why, with links to the docs.

## Why nothing reaches AWS or a browser

- **One env keyring, `demo`, and no KMS keyring.** Its key is in the deployment's `SECRETS_KEKS`, which the app declares and passes to the component as a reference. There are no AWS credentials anywhere in the demo. Release is off by default in the component; `demo` is declared `releasable: true` so that the release panel works.
- **No public function returns a value or a data key.** The page gets names, hints, times, ciphertexts, versions, events and check reports. Names, hints and events are [plain text](https://convex-secrets.dev/security/), and a `last4` or `first8` hint is part of the value. A test (`convex/safety.test.ts`) scans every public function's return validator: it fails on a missing one, on `v.any()`, and on a field named `value`, `dek`, `key` or `plaintext`.
- **Release is opened on the server.** The released key never leaves the action. In a real app it goes, with the ciphertexts, to a trusted worker outside Convex over an authenticated channel: see [Releasing keys](https://convex-secrets.dev/releasing-keys/).
- **Every public function takes the person from the session**, never from its arguments, and their group's name from their user id; the same test scans every public function's arguments for group, tenant, keyring, person, purpose and `before` fields.
- **Errors keep their codes.** The component's client throws a `SecretsError`, a plain `Error` that production redacts, so every public handler runs inside `surface` (`convex/errors.ts`), which re-throws it as a `ConvexError` with the code, the message and identifiers only.

## Sign-in

Sign-in is Convex Auth 2.1.0 with username and password, as in the [convex-objects demo](https://github.com/sayedhfatimi/convex-objects-demo): "Start a demo session" generates a random username and password in the browser, signs up, and keeps neither. The app exports no password sign-in and no password change. A session lasts at most 24 hours.

## Limits, expiry and retention

- **Secrets.** At most 10 per person (a put over an existing name still works at 10), each value at most 256 UTF-8 bytes. Both caps are the demo's own, under the component's 100 secrets in a group and 32 KiB a value.
- **Sign-ups.** One every 3 seconds in bursts of 10, and 1,000 a day, across the demo.
- **Writes** (put, delete, delete all, the guess, rotate, release, check): 20 a minute per person, in bursts of 10.
- **Puts.** 100 a day per person, 5,000 a day in all.
- **New groups.** Starting a new group (a first put, or the first put after "Delete all"): up to 20 a day per person. Puts sent at the same moment before the group exists can each use one up, though only one group is made.
- **Rotations and releases.** 20 of each a day per person.
- **Check.** One every 10 seconds across the demo.
- **How they are taken.** Daily windows reset at 00:00 UTC. A delete and a guess take their limits in the mutation that does the work, so a refused or failed one spends nothing. A put is an action with two mutations. The first, `admitPut`, takes the `writes` token, checks the value's size and, before a group is made, checks that the daily puts limits aren't used up and takes one of the person's new groups: the `writes` token stays taken even when the put is refused. The second does the put and takes the puts limits, so a refused or failed put spends no shared budget. Rotate, release and check have to be actions: each first runs one internal mutation, `admit`, which checks the sign-in, that there is something to act on and the limit, in one transaction. Once admitted, the token is spent, even if the component then fails.
- **People are erased 24 hours after sign-up.** A cron every 5 minutes erases each one: their group (every secret and the wrapped data key), Convex Auth sessions, username, per-person limits and user row. A run takes at most 50 steps, and a person whose step fails is skipped and tried again on the next run.
- **Events are erased 24 hours after they happen**, by their own age and not their person's, so a late put's record and the `group_deleted` record can outlive the person by up to a day. The same cron calls `pruneEvents` when nobody is due.
- No cookies, no analytics, no web fonts and no third-party requests from the page. The sign-in stays in the browser's local storage.

## What remains

1. **Convex Auth leaves a little residue** per sign-up (the password component's row and the core's `createdUserIds` row), as in the convex-objects demo. The daily sign-up limit bounds it.
2. **Sign-ups are anonymous.** Only the global limits stop someone using up a daily budget.
3. **A refused first put can still leave an empty group**, with its wrapped data key, when the refusal comes after the group is made: from the component (a name with an invisible character, say, is `invalid_argument` only once the group exists), or from a daily limit on puts that other puts used up while the group was being made. A put refused as too long, or on a daily limit already used up, makes none. The group stays until "Delete all" or retention removes it, and the limit on new groups bounds how often one can be made.
4. **The limits don't bound every call.** Queries aren't rate-limited, and a refused or failed mutation rolls back the token it took, so it can be repeated. A put's `writes` token is the exception: `admitPut` commits it first.
5. **Erasing doesn't reach a backup.** `deleteGroup` removes the wrapped data key from the live tables only: a backup taken before still holds it, and opens while the keyring's key exists ([Security](https://convex-secrets.dev/security/)).

## Run it yourself

You need [Bun](https://bun.sh). No AWS account or provider key is needed.

```sh
bun install
bun run dev:backend
```

`bun run dev:backend` starts a local Convex backend and writes `.env.local` with `VITE_CONVEX_URL`. Then give the backend the `demo` keyring's key, piped in so that it is never an argument:

```sh
printf 'demo:1:%s' "$(openssl rand -base64 32)" | bunx --bun convex env set SECRETS_KEKS
```

Set it once: replacing the key under the same version leaves the groups already stored unreadable. In a second terminal start the page with `bun run dev`.

`bun run check` runs Biome, the type checks for the app, `convex/` and `scripts/`, and the tests, which run the real component under `convex-test`. With the local backend running, `bun run smoke` signs up and drives the demo's public functions end to end over HTTP (a put, a right and a wrong guess, a data-key rotation, a release, the check and the activity), through the real `app.env.SECRETS_KEKS` binding, which `convex-test` can't cover. A second run within 10 seconds is refused at the check.

## The component

The demo uses [`@sayedhfatimi/convex-secrets`](https://www.npmjs.com/package/@sayedhfatimi/convex-secrets) `^0.1.0` from npm.

## Deploy

The site is a static Vite build served by a Cloudflare Worker (`convex-secrets-demo`, assets only: `wrangler.jsonc`), and Convex deploys with it. `.github/workflows/deploy.yml` runs `bunx convex deploy --cmd 'bun run build' --cmd-url-env-var-name VITE_CONVEX_URL`, so each deploy ships the backend first and builds the page against it, then `bunx wrangler deploy` uploads `dist/`. The production deployment needs `SECRETS_KEKS` set (`demo:1:<base64 of 32 bytes>`, piped into `convex env set`) **before** the first deploy: without it every secrets call that needs the key fails with `key_unavailable`. Convex Auth needs no keys set.

**Merging to `main` deploys to production at once** (once `AUTO_DEPLOY` is on), public from that build.

- **Trigger:** a push to `main` deploys only when the repository variable `AUTO_DEPLOY` is `true`; otherwise the run deploys nothing and says so in a warning. Running the workflow by hand from `main` always deploys.
- **Secrets:** `CONVEX_DEPLOY_KEY` (a production deploy key from the Convex dashboard) and `CLOUDFLARE_API_TOKEN` are secrets of the GitHub environment `cloudflare-production`, which admits only `main`. `CLOUDFLARE_ACCOUNT_ID` is a repository variable.
- **Preview:** `.github/workflows/preview.yml` (run by hand from `main`, after the first deploy) builds against the production Convex URL (the repository variable `CONVEX_URL`) and uploads a version to `https://preview-convex-secrets-demo.sayedhfatimi.workers.dev/` without touching the live demo. It talks to production Convex, so sign-ups there are real.

`public/_headers` sets the security headers, and the build copies it into `dist/` (`src/headers.test.ts` checks them): `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, and a Content Security Policy whose `connect-src` allows only the page itself and `*.convex.cloud`.

## Licence

Apache-2.0. See [LICENSE](LICENSE).
