type Diagnostics = {
  activeConnections: number;
  activeUsers: number;
  activeSubscriptions: number;
  capturedAt: string;
  disconnectWindowStartedAt: string | null;
  disconnectWindowMs: number;
  disconnects: Record<string, number>;
  enabled: boolean;
  journalConfigured: boolean;
};
type Collaboration = {
  conflicts: number;
  windowMs: number;
  lastConflictAt: string | null;
  capturedAt: string;
};
export function RealtimeDiagnostics({
  diagnostics,
  collaboration,
}: {
  diagnostics?: Diagnostics | null;
  collaboration?: Collaboration | null;
}) {
  return (
    <section aria-label="Scoped realtime diagnostics">
      <h4>Realtime presence and connections</h4>
      <p>
        Tenant aggregate for this application process only. No user IDs, session IDs or channel
        names are returned. Not a cluster-wide count.
      </p>
      {diagnostics ? (
        <>
          <dl>
            <dt>Active connections</dt>
            <dd>{diagnostics.activeConnections}</dd>
            <dt>Active users</dt>
            <dd>{diagnostics.activeUsers}</dd>
            <dt>Active subscriptions</dt>
            <dd>{diagnostics.activeSubscriptions}</dd>
            <dt>Captured</dt>
            <dd>{diagnostics.capturedAt}</dd>
          </dl>
          <h5>Disconnect reasons</h5>
          <p>
            Bounded one-hour process history; recent entries may be evicted on capacity or restart.
          </p>
          <ul>
            {Object.entries(diagnostics.disconnects).map(([reason, count]) => (
              <li key={reason}>
                {reason}: {count}
              </li>
            ))}
          </ul>
          <p>Replay journal: {diagnostics.journalConfigured ? 'Configured' : 'Not configured'}</p>
        </>
      ) : (
        <p>Realtime provider unavailable.</p>
      )}
      <h4>Collaboration revision conflicts</h4>
      {collaboration ? (
        <p>
          {collaboration.conflicts} conflicts in the observed{' '}
          {Math.round(collaboration.windowMs / 60000)} minute window. Last conflict:{' '}
          {collaboration.lastConflictAt ?? 'None observed'}. Captured: {collaboration.capturedAt}.
        </p>
      ) : (
        <p>Collaboration diagnostics provider unavailable.</p>
      )}
    </section>
  );
}
