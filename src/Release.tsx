import { useAction } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { api } from "../convex/_generated/api";
import { Refusal, refusalOf, useRun } from "./refusal";
import { useSecrets } from "./Secrets";
import { useStored } from "./Stored";

const RELEASING = "https://convex-secrets.dev/releasing-keys/";

type Opened = FunctionReturnType<typeof api.release.releaseAndOpen>;

/** Release the group's data key and open its values, all on the server. */
export function Release() {
  const release = useAction(api.release.releaseAndOpen);
  const stored = useSecrets();
  const sealed = useStored();
  // The group's data key now: `undefined` before the first put or while loading.
  const dekVersion =
    sealed.status === "success" ? sealed.data?.dekVersion : undefined;
  // The results, with the data key they were released under.
  const [opened, setOpened] = useState<{ at?: number; results: Opened }>();
  const { pending, refusal, run } = useRun();

  // A rotation, or "Delete all" and a new put, makes the results stale: clear
  // them (React's way to reset state when a value changes, during render).
  const [seen, setSeen] = useState(dekVersion);
  if (seen !== dekVersion) {
    setSeen(dekVersion);
    setOpened(undefined);
  }

  const start = async () => {
    setOpened(undefined);
    const at = dekVersion;
    const result = await run(() => release({}));
    if (result) setOpened({ at, results: result });
  };

  if (stored.status === "pending") return <p className="muted">Loading…</p>;
  if (stored.status === "error") {
    return <Refusal refusal={refusalOf(stored.error)} />;
  }
  const empty = stored.data.length === 0;
  // `[]`: the group was emptied after the release was let through. Said while
  // the list is still empty, even if the data key is gone.
  const emptied = empty && opened?.results.length === 0;
  // Results only while no rotation has happened since the click.
  const shown = opened && !empty && opened.at === dekVersion ? opened : null;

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
        {emptied && (
          <p className="small muted">
            Your group was emptied while this ran: the release is still
            recorded, and there was nothing to open.
          </p>
        )}
        {shown && (
          <ul className="rows objects">
            {shown.results.map(({ name, matches }) => (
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
        A release that meets a rotation of your data key releases once more, so
        Activity then shows a second <code>key_released</code>.
      </p>
      <p className="muted small">
        20 releases a day. A release that fails after it was let through still
        spends one.
      </p>
      <Refusal refusal={refusal} />
    </>
  );
}
