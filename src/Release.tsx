import { useAction } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { api } from "../convex/_generated/api";
import { Refusal, refusalOf, useRun } from "./refusal";
import { useSecrets } from "./Secrets";

const RELEASING = "https://convex-secrets.dev/releasing-keys/";

type Opened = FunctionReturnType<typeof api.release.releaseAndOpen>;

/** Release the group's data key and open its values, all on the server. */
export function Release() {
  const release = useAction(api.release.releaseAndOpen);
  const stored = useSecrets();
  const [opened, setOpened] = useState<Opened>();
  const { pending, refusal, run } = useRun();

  const start = async () => {
    setOpened(undefined);
    const result = await run(() => release({}));
    if (result) setOpened(result);
  };

  if (stored.status === "pending") return <p className="muted">Loading…</p>;
  if (stored.status === "error") {
    return <Refusal refusal={refusalOf(stored.error)} />;
  }
  const empty = stored.data.length === 0;

  return (
    <>
      <p className="small muted">
        Here the server releases the key and opens the values itself, and
        answers only whether each one matches. In a real app the key goes to a{" "}
        <a href={RELEASING}>trusted worker outside Convex</a> over an
        authenticated channel.
      </p>
      <div className="actions">
        <button type="button" disabled={pending || empty} onClick={start}>
          {pending ? "Releasing…" : "Release and open"}
        </button>
        {empty && <span className="small muted">Put a secret first.</span>}
      </div>
      <div aria-live="polite">
        {opened && !empty && (
          <ul className="rows objects">
            {opened.map(({ name, matches }) => (
              <li key={name}>
                <div className="object-head">
                  <code className="object-name">{name}</code>
                  <code className="token">opened</code>
                  <span className="small muted">
                    {matches
                      ? "matches the stored value"
                      : "does not match the stored value"}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="muted small">
        20 releases a day. A release that fails after it was let through still
        spends one.
      </p>
      <Refusal refusal={refusal} />
    </>
  );
}
