import { useQuery_experimental } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../convex/_generated/api";
import { clock, Refusal, refusalOf } from "./refusal";

const FORMAT = "https://convex-secrets.dev/format/";

type Sealed = NonNullable<
  FunctionReturnType<typeof api.stored.storedRecords>
>["secrets"][number];

/** The caller's group as stored: `null` before the first put. */
export function useStored() {
  return useQuery_experimental({ query: api.stored.storedRecords, args: {} });
}

function Row({ secret }: { secret: Sealed }) {
  return (
    <li>
      <div className="object-head">
        <code className="object-name">{secret.name}</code>
        <span className="small muted">
          {secret.bytes} bytes, updated {clock(secret.updatedAt)}
        </span>
      </div>
      {/* A field, so a long ciphertext is cut off but all of it selects. */}
      <input
        className="ciphertext"
        readOnly
        value={secret.ciphertext}
        aria-label={`Ciphertext of ${secret.name}, base64`}
        onFocus={(e) => e.target.select()}
      />
    </li>
  );
}

/** The sealed records: ciphertexts and versions, never a value or a key. */
export function Stored() {
  const stored = useStored();

  if (stored.status === "pending") return <p className="muted">Loading…</p>;
  if (stored.status === "error") {
    return <Refusal refusal={refusalOf(stored.error)} />;
  }
  const group = stored.data;

  return (
    <>
      <p className="small muted">
        Each ciphertext is base64 of{" "}
        <a href={FORMAT}>version byte · nonce · ciphertext · tag</a>: the
        value's bytes plus 29.
      </p>
      {group === null ? (
        <p className="muted">Put a secret first.</p>
      ) : (
        <>
          <dl className="facts">
            <dt>dekVersion</dt>
            <dd>{group.dekVersion}</dd>
            <dt>formatVersion</dt>
            <dd>{group.formatVersion}</dd>
          </dl>
          {group.secrets.length === 0 ? (
            <p className="muted">No secrets yet.</p>
          ) : (
            <ul className="rows objects">
              {group.secrets.map((secret) => (
                <Row key={secret.name} secret={secret} />
              ))}
            </ul>
          )}
        </>
      )}
    </>
  );
}
