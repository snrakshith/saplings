import { useStarterFetch } from '../../../lib/api.js';
import { RequireSession } from '../../../app/RequireSession.js';
import { useSession } from '../../../core/session.js';

type AuditEvent = { id: string; at: string; action: string; resourceType: string };
function ActivityList() {
  const { data, error } = useStarterFetch<{ events: AuditEvent[] }>('/api/starter/activity');
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Loading activity…</p>;
  if (!data.events.length) return <p>No workspace activity yet.</p>;
  return (
    <ul className="activity-list">
      {data.events.map((event) => (
        <li key={event.id}>
          <strong>{event.action}</strong>
          <span>{event.resourceType}</span>
          <time dateTime={event.at}>{new Date(event.at).toLocaleString()}</time>
        </li>
      ))}
    </ul>
  );
}
export function ActivityPage() {
  const { session } = useSession();
  return (
    <>
      <h1>Activity</h1>
      <RequireSession message="Sign in to view workspace activity">
        {session?.canReadActivity ? (
          <ActivityList />
        ) : (
          <p>Only workspace authors and reviewers can view activity.</p>
        )}
      </RequireSession>
    </>
  );
}
