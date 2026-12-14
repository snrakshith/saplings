import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';

export function TicketAssignment({
  rows,
  busy,
  save,
}: {
  rows: Record<string, unknown>[];
  busy: boolean;
  save: (input: {
    action: 'assign';
    id: string;
    assigneeId: string;
    expectedRevision: number;
  }) => void;
}) {
  const [assignees, setAssignees] = useState<Record<string, string>>({});
  return (
    <section>
      <h3>Assign support tickets</h3>
      <p>Only verified tenant support agents with ticket management permission can be assigned.</p>
      {rows
        .filter(
          (row) =>
            typeof row.id === 'string' &&
            typeof row.revision === 'number' &&
            ['open', 'pending'].includes(String(row.status)),
        )
        .map((row) => {
          const id = String(row.id);
          return (
            <form
              key={id}
              onSubmit={(event) => {
                event.preventDefault();
                if (assignees[id]?.trim())
                  save({
                    action: 'assign',
                    id,
                    assigneeId: assignees[id].trim(),
                    expectedRevision: Number(row.revision),
                  });
              }}
            >
              <p>
                {String(row.subject ?? id)} — {String(row.assigneeId ?? 'Unassigned')}
              </p>
              <label className="field">
                Support agent user ID
                <input
                  value={assignees[id] ?? ''}
                  required
                  maxLength={200}
                  disabled={busy}
                  onChange={(event) =>
                    setAssignees((old) => ({ ...old, [id]: event.target.value }))
                  }
                />
              </label>
              <Button type="submit" disabled={busy || !assignees[id]?.trim()}>
                Assign
              </Button>
            </form>
          );
        })}
    </section>
  );
}
