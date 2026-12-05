import { Button } from '@saplings/murphi-ui';

const transitions: Record<string, string[]> = {
  open: ['pending', 'resolved', 'closed'],
  pending: ['open', 'resolved', 'closed'],
  resolved: ['open', 'closed'],
};

const findingTransitions: Record<string, string[]> = {
  open: ['in_progress', 'resolved'],
  in_progress: ['open', 'resolved'],
  resolved: ['open'],
};

export function TicketTransitions({
  rows,
  busy,
  save,
  findings = false,
}: {
  rows: Record<string, unknown>[];
  findings?: boolean;
  busy: boolean;
  save: (input: { id: string; expectedStatus: string; status: string }) => void;
}) {
  const allowed = findings ? findingTransitions : transitions;
  return (
    <section>
      <h3>{findings ? 'Track security remediation' : 'Manage ticket lifecycle'}</h3>
      {findings && <p>Status records operator review; it does not verify remediation.</p>}
      {rows.map((row) => {
        if (
          typeof row.id !== 'string' ||
          typeof row.status !== 'string' ||
          !Object.hasOwn(allowed, row.status)
        )
          return null;
        const id = row.id;
        const expectedStatus = row.status;
        return (
          <div key={id}>
            <p>
              {String(row.subject ?? row.title ?? id)} — {expectedStatus}
            </p>
            {allowed[expectedStatus].map((status) => (
              <Button
                key={status}
                type="button"
                disabled={busy}
                onClick={() => {
                  if (window.confirm('Change recorded status to ' + status + '?'))
                    save({ id, expectedStatus, status });
                }}
              >
                {status}
              </Button>
            ))}
          </div>
        );
      })}
    </section>
  );
}
