import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';

export function MetadataEditor({
  templates,
  rows,
  busy,
  submit,
}: {
  templates: boolean;
  rows: Record<string, unknown>[];
  busy: boolean;
  submit: (input: Record<string, unknown>) => void;
}) {
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [body, setBody] = useState('');
  const [provider, setProvider] = useState('');
  const [expectedRevision, setExpectedRevision] = useState<number>();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (id && !window.confirm('Replace the selected record with the entered values?')) return;
        submit({
          action: id ? 'update' : 'create',
          ...(id && { id, expectedRevision }),
          ...(!templates && { provider: provider || null }),
          name: name.trim(),
          ...(templates && { body }),
        });
      }}
    >
      <h4>{templates ? 'Notification template' : 'Integration metadata'}</h4>
      <p>
        {templates
          ? 'Enter plain text. Saving a template does not send a notification.'
          : 'Manage display names and a host diagnostic reference. Provider credentials and endpoints are configured by the host.'}
      </p>
      {!templates && (
        <table>
          <caption>Integration metadata inventory (loaded records)</caption>
          <thead>
            <tr>
              <th>Integration</th>
              <th>Provider reference</th>
              <th>Revision</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={String(row.id)}>
                <td>{String(row.name ?? row.id)}</td>
                <td>{String(row.provider ?? 'Unlinked')}</td>
                <td>{String(row.revision ?? 'Unknown')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <label className="field">
        Record
        <select
          value={id}
          disabled={busy}
          onChange={(event) => {
            const next = event.target.value;
            setId(next);
            const row = rows.find((row) => row.id === next);
            setName(String(row?.name ?? ''));
            setProvider(String(row?.provider ?? ''));
            setExpectedRevision(typeof row?.revision === 'number' ? row.revision : undefined);
            setBody('');
          }}
        >
          <option value="">New record</option>
          {rows.map((row) => (
            <option key={String(row.id)} value={String(row.id)}>
              {String(row.name ?? row.id)}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Display name
        <input
          required
          maxLength={200}
          value={name}
          disabled={busy}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      {!templates && (
        <label className="field">
          Host diagnostic reference
          <select value={provider} disabled={busy} onChange={(e) => setProvider(e.target.value)}>
            <option value="">Unlinked</option>
            {['storage', 'mail', 'ses', 'sns', 'valkey', 'database'].map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
      )}
      {id && (
        <p>Editing revision {expectedRevision ?? 'unknown'}. Reload before retrying a conflict.</p>
      )}
      {templates && (
        <label className="field">
          Replacement template body
          <textarea
            required
            maxLength={4096}
            value={body}
            disabled={busy}
            onChange={(event) => setBody(event.target.value)}
          />
        </label>
      )}
      <Button
        type="submit"
        disabled={
          busy ||
          !name.trim() ||
          (templates && !body.trim()) ||
          (!!id && expectedRevision === undefined)
        }
      >
        {id ? 'Update record' : 'Create record'}
      </Button>
      {id && (
        <Button
          type="button"
          disabled={busy || expectedRevision === undefined}
          onClick={() => {
            if (window.confirm('Delete the selected metadata record?'))
              submit({ action: 'delete', id, expectedRevision });
          }}
        >
          Delete record
        </Button>
      )}
    </form>
  );
}
