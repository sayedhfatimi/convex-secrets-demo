import { useQuery_experimental as useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { clock, Refusal, refusalOf } from "./refusal";

/** The events of the caller's group, newest first. */
export function Activity() {
  const events = useQuery({ query: api.activity.myActivity, args: {} });
  if (events.status === "pending") return <p className="muted">Loading…</p>;
  if (events.status === "error") {
    return <Refusal refusal={refusalOf(events.error)} />;
  }
  if (events.data.length === 0) {
    return <p className="muted small">No events yet.</p>;
  }
  return (
    <div className="table-wrap">
      <table className="audit">
        <thead>
          <tr>
            <th scope="col">Event</th>
            <th scope="col">Name</th>
            <th scope="col">Purpose</th>
            <th scope="col">At</th>
          </tr>
        </thead>
        <tbody>
          {events.data.map((event, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: events have no id, and the rows hold no state.
            <tr key={i}>
              <td>
                <span className={`event event-${event.kind}`}>
                  {event.kind}
                </span>
              </td>
              <td>
                {event.name && <code className="token">{event.name}</code>}
              </td>
              <td className="detail">{event.purpose ?? ""}</td>
              <td>
                <time dateTime={new Date(event.at).toISOString()}>
                  {clock(event.at)}
                </time>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
