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
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (id && !window.confirm('Replace the selected record with the entered values?')) return;
        submit({
          action: id ? 'update' : 'create',
          ...(id && { id }),
          name: name.trim(),
          ...(templates && { body }),
        });
      }}
    >
      <h4>{templates ? 'Notification template' : 'Integration metadata'}</h4>
      <p>
        {templates
          ? 'Enter plain text. Saving a template does not send a notification.'
          : 'Manage display names only. Provider credentials and endpoints are configured by the host.'}
      </p>
      <label className="field">
        Record
        <select
          value={id}
          disabled={busy}
          onChange={(event) => {
            const next = event.target.value;
            setId(next);
            setName(String(rows.find((row) => row.id === next)?.name ?? ''));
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
      <Button type="submit" disabled={busy || !name.trim() || (templates && !body.trim())}>
        {id ? 'Update record' : 'Create record'}
      </Button>
      {id && (
        <Button
          type="button"
          disabled={busy}
          onClick={() => {
            if (window.confirm('Delete the selected metadata record?'))
              submit({ action: 'delete', id });
          }}
        >
          Delete record
        </Button>
      )}
    </form>
  );
}
