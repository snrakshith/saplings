import { Button } from '@saplings/murphi-ui';

const transitions: Record<string, string[]> = {
  open: ['pending', 'resolved', 'closed'],
  pending: ['open', 'resolved', 'closed'],
  resolved: ['open', 'closed'],
};

export function TicketTransitions({
  rows,
  busy,
  save,
}: {
  rows: Record<string, unknown>[];
  busy: boolean;
  save: (input: { id: string; expectedStatus: string; status: string }) => void;
}) {
  return (
    <section>
      <h3>Manage ticket lifecycle</h3>
      {rows.map((row) => {
        if (
          typeof row.id !== 'string' ||
          typeof row.status !== 'string' ||
          !Object.hasOwn(transitions, row.status)
        )
          return null;
        const id = row.id;
        const expectedStatus = row.status;
        return (
          <div key={id}>
            <p>
              {String(row.subject ?? id)} — {expectedStatus}
            </p>
            {transitions[expectedStatus].map((status) => (
              <Button
                key={status}
                type="button"
                disabled={busy}
                onClick={() => {
                  if (window.confirm('Move ticket to ' + status + '?'))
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
