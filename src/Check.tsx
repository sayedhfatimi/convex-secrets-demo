import { useAction } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { api } from "../convex/_generated/api";
import { Refusal, useRun } from "./refusal";

type Report = FunctionReturnType<typeof api.check.runCheck>[number];

function Keyring({ report }: { report: Report }) {
  return (
    <>
      <p>
        <code className="object-name">{report.keyring}</code>{" "}
        <code className="token">{report.ok ? "ready" : "not ready"}</code>
      </p>
      <ul className="rows objects">
        {report.steps.map(({ step, ok, detail }) => (
          <li key={step}>
            <div className="object-head">
              <code className="object-name">{step}</code>
              <code className="token">{ok ? "ok" : "failed"}</code>
              {detail && <span className="small muted">{detail}</span>}
            </div>
          </li>
        ))}
      </ul>
      <dl className="facts">
        {report.versions && (
          <>
            <dt>versions present</dt>
            <dd>{report.versions.join(", ") || "none"}</dd>
          </>
        )}
        {report.groupsNeedingMissingVersions !== undefined && (
          <>
            <dt>groups needing a missing version</dt>
            <dd>{report.groupsNeedingMissingVersions}</dd>
          </>
        )}
      </dl>
    </>
  );
}

/** The component's readiness check of the demo's keyring. */
export function Check() {
  const check = useAction(api.check.runCheck);
  const [report, setReport] = useState<Report[]>();
  const { pending, refusal, run } = useRun();

  const start = async () => {
    setReport(undefined);
    const result = await run(() => check({}));
    if (result) setReport(result);
  };

  return (
    <>
      <div className="actions">
        <button type="button" disabled={pending} onClick={start}>
          {pending ? "Checking…" : "Run the check"}
        </button>
        <span className="small muted">
          One every 10 seconds, for all visitors together.
        </span>
      </div>
      <div aria-live="polite">
        {report?.map((r) => (
          <Keyring key={r.keyring} report={r} />
        ))}
      </div>
      <p className="muted small">
        An env keyring's report has no latency: that is KMS only.
      </p>
      <Refusal refusal={refusal} />
    </>
  );
}
