import { useAction, useMutation, useQuery_experimental } from "convex/react";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { type FormEvent, useState } from "react";
import { api } from "../convex/_generated/api";
import { fakeValue } from "./credentials";
import { clock, Refusal, refusalOf, useRun } from "./refusal";

export type Stored = FunctionReturnType<typeof api.secrets.listSecrets>[number];
type Hint = FunctionArgs<typeof api.secrets.putSecret>["hint"];
type HintChoice = "none" | "last4" | "first8" | "text";

export const NAMES = [
  "openai-key",
  "stripe-key",
  "bybit-key",
  "bluesky-app-password",
  "webhook-secret",
];

/** The caller's secrets: names, hints and times, never values. */
export function useSecrets() {
  return useQuery_experimental({ query: api.secrets.listSecrets, args: {} });
}

function Row({ secret }: { secret: Stored }) {
  const remove = useMutation(api.secrets.deleteSecret);
  const { pending, refusal, run } = useRun();
  return (
    <li>
      <div className="object-head">
        <code className="object-name">{secret.name}</code>
        {/* A hint of only spaces would show as an empty chip. */}
        {secret.hint !== undefined && secret.hint.trim() !== "" && (
          <code className="token">{secret.hint}</code>
        )}
        <span className="small muted">updated {clock(secret.updatedAt)}</span>
        <button
          type="button"
          className="secondary"
          disabled={pending}
          aria-label={`Delete ${secret.name}`}
          onClick={() => run(() => remove({ name: secret.name }))}
        >
          Delete
        </button>
      </div>
      <Refusal refusal={refusal} />
    </li>
  );
}

/** Put a secret, then list and delete the caller's. */
export function Secrets() {
  const put = useAction(api.secrets.putSecret);
  const removeAll = useMutation(api.secrets.deleteAll);
  const stored = useSecrets();
  const [name, setName] = useState(NAMES[0] as string);
  const [value, setValue] = useState(fakeValue);
  const [choice, setChoice] = useState<HintChoice>("last4");
  const [text, setText] = useState("");
  const putting = useRun();
  const clearing = useRun();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const hint: Hint = choice === "text" ? { text } : choice;
    await putting.run(async () => {
      await put({ name, value, hint });
      // A fresh value for the next put; a refused one stays to be edited.
      setValue(fakeValue());
    });
  };

  return (
    <>
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>Name (pick one or type your own)</span>
          <input
            list="secret-names"
            value={name}
            required
            spellCheck={false}
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
          />
          <datalist id="secret-names">
            {NAMES.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </label>
        <label className="field">
          <span>Value</span>
          <input
            value={value}
            required
            spellCheck={false}
            autoComplete="off"
            aria-describedby="value-warning"
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        <p className="warning small" id="value-warning">
          Don&apos;t paste a real secret: this is a public demo.
        </p>
        <label className="field">
          <span>Hint (stored in plain text)</span>
          <select
            value={choice}
            onChange={(e) => setChoice(e.target.value as HintChoice)}
          >
            <option value="none">none</option>
            <option value="last4">last4</option>
            <option value="first8">first8</option>
            <option value="text">your own text</option>
          </select>
        </label>
        {choice === "text" && (
          <label className="field">
            <span>Hint text</span>
            {/* Required, and not only spaces: an empty `{ text }` is no hint. */}
            <input
              value={text}
              required
              maxLength={64}
              pattern=".*\S.*"
              title="Type the hint, or pick none."
              onChange={(e) => setText(e.target.value)}
            />
          </label>
        )}
        <div className="actions">
          <button type="submit" disabled={putting.pending}>
            {putting.pending ? "Putting…" : "Put"}
          </button>
        </div>
      </form>
      <Refusal refusal={putting.refusal} />

      <h3 className="sub">Your secrets</h3>
      {stored.status === "pending" && <p className="muted">Loading…</p>}
      {stored.status === "error" && (
        <Refusal refusal={refusalOf(stored.error)} />
      )}
      {stored.status === "success" &&
        (stored.data.length === 0 ? (
          <p className="muted">No secrets yet.</p>
        ) : (
          <ul className="rows objects">
            {stored.data.map((secret) => (
              <Row key={secret.name} secret={secret} />
            ))}
          </ul>
        ))}
      <div className="actions">
        <button
          type="button"
          className="secondary"
          disabled={clearing.pending}
          onClick={() => clearing.run(() => removeAll({}))}
        >
          Delete all
        </button>
        <span className="small muted">
          Deletes your group: every secret and its data key.
        </span>
      </div>
      <Refusal refusal={clearing.refusal} />
    </>
  );
}
