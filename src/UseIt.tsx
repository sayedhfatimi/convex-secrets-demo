import { useMutation } from "convex/react";
import { type FormEvent, useState } from "react";
import { api } from "../convex/_generated/api";
import { Refusal, refusalOf, useRun } from "./refusal";
import { useSecrets } from "./Secrets";

/** Check a guess against a stored value, which the server never sends back. */
export function UseIt() {
  const check = useMutation(api.use.checkValue);
  const stored = useSecrets();
  const names =
    stored.status === "success" ? stored.data.map((s) => s.name) : [];
  const [picked, setPicked] = useState("");
  // A deleted name falls back to the first one stored.
  const name = names.includes(picked) ? picked : (names[0] ?? "");
  const [guess, setGuess] = useState("");
  // The answer belongs to the name and the guess it was asked about.
  const [answer, setAnswer] = useState<{
    name: string;
    guess: string;
    match: boolean;
  }>();
  const { pending, refusal, run } = useRun();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setAnswer(undefined);
    const result = await run(() => check({ name, guess }));
    if (result) setAnswer({ name, guess, match: result.match });
  };

  if (stored.status === "pending") return <p className="muted">Loading…</p>;
  if (stored.status === "error") {
    return <Refusal refusal={refusalOf(stored.error)} />;
  }
  if (names.length === 0) return <p className="muted">Put a secret first.</p>;

  return (
    <>
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>Secret</span>
          <select
            value={name}
            onChange={(e) => {
              setPicked(e.target.value);
              setAnswer(undefined);
            }}
          >
            {names.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Your guess at its value (not stored)</span>
          <input
            value={guess}
            spellCheck={false}
            autoComplete="off"
            onChange={(e) => {
              setGuess(e.target.value);
              setAnswer(undefined);
            }}
          />
        </label>
        <div className="actions">
          <button type="submit" disabled={pending}>
            {pending ? "Checking…" : "Check"}
          </button>
        </div>
      </form>
      <p aria-live="polite">
        {answer?.name === name && answer.guess === guess && (
          <code className="token">{answer.match ? "match" : "no match"}</code>
        )}
      </p>
      <Refusal refusal={refusal} />
    </>
  );
}
