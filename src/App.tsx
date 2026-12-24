import { useConvexAuth } from "convex/react";
import type { ReactNode } from "react";
import { Activity } from "./Activity";
import { Check } from "./Check";
import { CodePanel } from "./CodePanel";
import { Release } from "./Release";
import { Rotate } from "./Rotate";
import { type Region, shownIn } from "./regions";
import { Secrets } from "./Secrets";
import { SignIn } from "./SignIn";
import { Stored } from "./Stored";
import { ThemeToggle } from "./ThemeToggle";
import { UseIt } from "./UseIt";

const NPM = "https://www.npmjs.com/package/@sayedhfatimi/convex-secrets";
const COMPONENT_REPO = "https://github.com/sayedhfatimi/convex-secrets";
const DOCS = "https://convex-secrets.dev";
const DEMO_REPO = "https://github.com/sayedhfatimi/convex-secrets-demo";

/** A page of the docs, by its slug. */
const doc = (slug: string, anchor = "") => `${DOCS}/${slug}/${anchor}`;

/** A section: the live panel beside the code that drives it. */
function Demo({
  id,
  title,
  intro,
  code,
  children,
  open = false,
}: {
  id: string;
  title: string;
  intro: ReactNode;
  code: Region[];
  children: ReactNode;
  /** Shown signed out too (the sign-in panel). */
  open?: boolean;
}) {
  return (
    <section className="demo" id={id} aria-labelledby={`${id}-title`}>
      <div className="live">
        <h2 id={`${id}-title`}>{title}</h2>
        <div className="intro">{intro}</div>
        <div className="panel">
          {open ? children : <SignedIn>{children}</SignedIn>}
        </div>
      </div>
      <div className="code-column">
        {code.map((entry) => (
          <CodePanel key={`${entry.file}#${entry.region}`} {...entry} />
        ))}
      </div>
    </section>
  );
}

/** The panel, once there is a session; until then, a pointer to start one. */
function SignedIn({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  if (isLoading) return <p className="muted">…</p>;
  if (!isAuthenticated) {
    return (
      <p className="muted">
        <a href="#signin">Start a demo session</a> to try this.
      </p>
    );
  }
  return children;
}

/** The sentence every action-backed section carries (rotate, release, check). */
function Spends({ what }: { what: string }) {
  return (
    <p>
      {what} is an action, so a mutation (<code>admit</code>) lets it through
      first: it checks you&apos;re signed in and takes a token from its limit in
      one transaction, so a refusal spends nothing. Once let through, the token
      is spent, even if the component then fails.
    </p>
  );
}

export function App() {
  return (
    <>
      <header className="site">
        <ThemeToggle />
        <h1>
          <img
            className="on-light"
            src="/brand/convex-secrets.svg"
            alt="convex-secrets"
          />
          <img
            className="on-dark"
            src="/brand/convex-secrets.on-dark.svg"
            alt="convex-secrets"
          />
        </h1>
        <p className="lede">
          Secrets for Convex, each encrypted under a data key per group, with
          AWS KMS or env keys. This page uses an env keyring, so nothing here
          reaches AWS.
        </p>
        <p>Everything below is live, beside the code that drives it.</p>
        <nav>
          <a href={NPM}>npm</a>
          <a href={COMPONENT_REPO}>Component on GitHub</a>
          <a href={DOCS}>Docs</a>
          <a href={DEMO_REPO}>This demo&apos;s source</a>
        </nav>
      </header>
      <main>
        <Demo
          id="signin"
          title="Sign in"
          intro={
            <>
              <p>
                One button makes a throwaway Convex Auth account, with a
                username and password made in your browser that nobody keeps.
              </p>
              <p>
                Every function below takes you from your session, never from its
                arguments, and keeps your secrets in one group named from your
                user id (
                <a href={doc("groups-and-secrets")}>Groups and secrets</a>).
              </p>
            </>
          }
          code={shownIn("signin")}
          open
        >
          <SignIn />
        </Demo>
        <Demo
          id="secrets"
          title="Your secrets"
          intro={
            <>
              <p>
                Put a secret, then list and delete yours. Pick a name or type
                your own; the value is a fake one, made in your browser. Your
                first put makes your group, with its own data key wrapped by the{" "}
                <code>demo</code> keyring&apos;s key. It is an action, because a
                data key is made only in an action; the value is then stored
                from a mutation (
                <a href={doc("reads-and-writes")}>Reads and writes</a>). Each
                value is encrypted with AES-256-GCM under your group&apos;s data
                key and bound to its group and name (
                <a href={doc("groups-and-secrets")}>Groups and secrets</a>).
              </p>
              <p>
                No value reaches this browser: you see names, hints, times,
                ciphertexts, versions, events and reports. But names, hints and
                events are plain text, stored unencrypted, and they appear in
                errors (<a href={doc("security")}>Security</a>). A{" "}
                <code>last4</code> or <code>first8</code> hint is part of the
                value, and a stored ciphertext decodes to the value&apos;s UTF-8
                bytes plus 29 (<a href={doc("format")}>Stored format</a>).
              </p>
              <p>
                This demo holds at most 10 secrets per person and values of at
                most 256 bytes; the component allows 100 secrets in a group and
                32 KiB a value. Its own errors reach the page as they are: a
                name with an invisible character is{" "}
                <code>invalid_argument</code>.
              </p>
              <p>
                You can put 100 times a day, and start a new group (a first put,
                or the first put after Delete all) up to 20 times a day (first
                puts sent at the same moment can each use one up, though only
                one group is made). Every put takes one of your 20 writes a
                minute, even one that is refused; a refused put spends nothing
                from the budgets everyone shares.
              </p>
              <p>
                The keyring&apos;s declaration, first on the right, says{" "}
                <code>releasable: true</code>. Release is off by default in the
                component; it is on for this demo&apos;s only keyring so that
                the release panel below works (
                <a href={doc("releasing-keys")}>Releasing keys</a>). Its key is
                in the deployment&apos;s <code>SECRETS_KEKS</code>, which the
                app declares and passes to the component as a reference, never a
                literal (<a href={doc("env-keys")}>Env keys</a>).
              </p>
            </>
          }
          code={shownIn("secrets")}
        >
          <Secrets />
        </Demo>
        <Demo
          id="use"
          title="Use it on the server"
          intro={
            <>
              <p>
                Pick a secret and type a guess. A mutation reads the value with{" "}
                <code>getOrThrow</code> and answers only match or no match: the
                value never leaves the server, and your guess isn&apos;t stored.
                An env keyring&apos;s group can be read in a query or a
                mutation, since nothing leaves the deployment.
              </p>
              <p>
                In a real app this is where the value is used: sent to the
                service it is a key for, from the function that read it, and
                never returned to a client (
                <a href={doc("reads-and-writes")}>Reads and writes</a>).
              </p>
            </>
          }
          code={shownIn("use")}
        >
          <UseIt />
        </Demo>
        <Demo
          id="stored"
          title="What's stored"
          intro={
            <>
              <p>
                What the database holds for your group, read with{" "}
                <code>sealed</code>: each ciphertext in base64 with its length,
                and your group&apos;s <code>dekVersion</code> and{" "}
                <code>formatVersion</code>. Without the keys, a copy of these is
                useless (<a href={doc("security")}>Security</a>).
              </p>
              <p>
                Each ciphertext is the format&apos;s version byte, a 12-byte
                nonce, the encrypted value (as long as its UTF-8 bytes) and a
                16-byte tag (<a href={doc("format")}>Stored format</a>). Put the
                same name again, even with the same value, and its ciphertext
                changes: every encryption draws a fresh random nonce.
              </p>
            </>
          }
          code={shownIn("stored")}
        >
          <Stored />
        </Demo>
        <Demo
          id="rotate"
          title="Rotate the data key"
          intro={
            <>
              <p>
                <code>rotateGroup</code> gives your group a new data key,
                re-encrypts every value under it and swaps them in one mutation
                that bumps <code>dekVersion</code> (
                <a href={doc("rotation", "#rotating-a-groups-dek")}>Rotation</a>
                ). Every ciphertext above changes, and Use it on the server
                still matches. It also invalidates every key released before:
                that is how to cut off a worker whose key leaked (
                <a
                  href={doc(
                    "releasing-keys",
                    "#what-rotation-does-to-a-released-key",
                  )}
                >
                  Releasing keys
                </a>
                ).
              </p>
              <Spends what="A rotation" />
              <p>
                Rotating the keyring&apos;s own key (the KEK) means adding a
                version to the deployment&apos;s <code>SECRETS_KEKS</code>: an
                operator&apos;s step a visitor can&apos;t take. So the steps and{" "}
                <code>rotateKek</code> are on the right as code only (
                <a href={doc("env-keys", "#adding-a-version-and-rotating")}>
                  Env keys
                </a>
                ). A KEK rotation re-wraps every group&apos;s data key and
                leaves the values as they are.
              </p>
            </>
          }
          code={shownIn("rotate")}
        >
          <Rotate />
        </Demo>
        <Demo
          id="release"
          title="Release and open"
          intro={
            <>
              <p>
                One action releases your group&apos;s data key, reads its
                ciphertexts and opens them with <code>openSealed</code> from{" "}
                <code>@sayedhfatimi/convex-secrets/envelope</code>. It answers
                each name as opened, and whether it equals the value the
                component reads now; the key never leaves the action. In a real
                app the key goes to a trusted worker outside Convex over an
                authenticated channel (
                <a href={doc("releasing-keys")}>Releasing keys</a>).
              </p>
              <p>
                A released key leaves the component&apos;s protection: whoever
                holds it opens every value of the group until its data key is
                rotated. Every release is recorded as a{" "}
                <code>key_released</code> event with its purpose (here{" "}
                <code>demo</code>), which appears in Activity below. An empty
                group is refused before any release, since each one widens
                exposure; a secret deleted in another tab at that moment can
                still let one through, which is recorded and opens nothing.
              </p>
              <Spends what="A release" />
            </>
          }
          code={shownIn("release")}
        >
          <Release />
        </Demo>
        <Demo
          id="check"
          title="Readiness check"
          intro={
            <>
              <p>
                <code>check</code> runs a round trip through the{" "}
                <code>demo</code> keyring and reports it step by step:{" "}
                <code>keks present</code>, <code>versions</code>,{" "}
                <code>round trip</code> (a new data key wrapped, unwrapped, and
                a probe sealed and opened under it) and <code>groups</code>,
                with the versions present and how many groups need a version
                that is missing. It stores nothing but one <code>check</code>{" "}
                event (<a href={doc("check")}>Check</a>).
              </p>
              <p>
                An env keyring&apos;s report has no latency:{" "}
                <code>latencyMs</code> is the KMS round trip&apos;s time, so
                only a KMS keyring&apos;s report has one.
              </p>
              <Spends what="A check" />
            </>
          }
          code={shownIn("check")}
        >
          <Check />
        </Demo>
        <Demo
          id="activity"
          title="Activity"
          intro={
            <>
              <p>
                The component&apos;s events for your group, newest first:{" "}
                <code>put</code>, <code>delete</code>,{" "}
                <code>group_created</code>, <code>group_deleted</code>,{" "}
                <code>dek_rotated</code> and <code>key_released</code>, never a
                value or a key (<a href={doc("events")}>Events</a>).{" "}
                <code>check</code> events are global, recorded for the keyring
                with no group, so they aren&apos;t shown per person. Events
                record changes and releases, not reads: using a value on the
                server leaves none.
              </p>
              <p>
                Nothing prunes events on its own. The demo&apos;s cron deletes
                them 24 hours after they happen, with <code>pruneEvents</code>,
                500 a call, and erases each person 24 hours after sign-up.
              </p>
            </>
          }
          code={shownIn("activity")}
        >
          <Activity />
        </Demo>
        <section className="limits" aria-labelledby="limits-title">
          <h2 id="limits-title">What this demo can&apos;t show, and why</h2>
          <ul>
            <li>
              <strong>AWS KMS keyrings</strong>: a public page must never hold
              AWS credentials (<a href={doc("aws-kms")}>AWS KMS</a>,{" "}
              <a href={doc("verified-live")}>Verified live</a>).
            </li>
            <li>
              <strong>KEK rotation and moves between keyrings</strong>: they are
              operator steps. <a href={doc("env-keys")}>Env keys</a> links the
              full procedure, with its confirming pass, and{" "}
              <a href={doc("rotation")}>Rotation</a> covers moves.
            </li>
            <li>
              <strong>A worker outside Convex opening released values</strong>:
              here the server opens them itself, and the key never leaves it (
              <a href={doc("releasing-keys")}>Releasing keys</a>).
            </li>
            <li>
              <strong>Tenants</strong> beyond you: one visitor, one group.
            </li>
            <li>
              <strong>
                A KMS keyring&apos;s <code>wrong_context</code> from queries
              </strong>
              : there is no KMS keyring here.
            </li>
          </ul>
          <p>
            All of it is in the <a href={DOCS}>docs</a>.
          </p>
        </section>
      </main>
      <footer className="site">
        <p>
          No cookies, no analytics. Your sign-in stays in this browser&apos;s
          local storage. Values here are fake. Your secrets, account and session
          are deleted 24 hours after sign-up, activity records 24 hours after
          they happen.
        </p>
        <a
          className="endorsement"
          href="https://valeon.blog/about/"
          aria-label="A Valeon project"
        >
          <img
            className="on-light"
            src="/brand/valeon-endorsement.svg"
            alt=""
          />
          <img
            className="on-dark"
            src="/brand/valeon-endorsement.on-dark.svg"
            alt=""
          />
        </a>
      </footer>
    </>
  );
}
