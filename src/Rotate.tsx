import { useAction } from "convex/react";
import { useState } from "react";
import { api } from "../convex/_generated/api";
import { Refusal, refusalOf, useRun } from "./refusal";
import { useStored } from "./Stored";

/** Give the caller's group a new data key. */
export function Rotate() {
  const rotate = useAction(api.rotate.rotateMyKey);
  const stored = useStored();
  const [rotated, setRotated] = useState<number>();
  const { pending, refusal, run } = useRun();

  const start = async () => {
    setRotated(undefined);
    const result = await run(() => rotate({}));
    if (result) setRotated(result.dekVersion);
  };

  if (stored.status === "pending") return <p className="muted">Loading…</p>;
  if (stored.status === "error") {
    return <Refusal refusal={refusalOf(stored.error)} />;
  }
  const group = stored.data;

  return (
    <>
      <div className="actions">
        <button
          type="button"
          disabled={pending || group === null}
          onClick={start}
        >
          {pending ? "Rotating…" : "Rotate the data key"}
        </button>
        {group === null && (
          <span className="small muted">Put a secret first.</span>
        )}
      </div>
      <p aria-live="polite">
        {/* Only while it is still the group's key: "Delete all" and a new put
            start the group over. */}
        {rotated !== undefined && group?.dekVersion === rotated && (
          <>
            Rotated: <code className="token">dekVersion {rotated}</code>. Every
            ciphertext above changed, and the values still match.
          </>
        )}
      </p>
      <p className="muted small">
        20 rotations a day. A rotation that fails after it was let through still
        spends one.
      </p>
      <Refusal refusal={refusal} />
    </>
  );
}
