import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';

export function NameEditor({
  label,
  initial,
  save,
}: {
  label: string;
  initial: string;
  save: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <details>
      <summary>Edit {label.toLowerCase()}</summary>
      <p>Local directory label only. Runtime IDs and native documents are unchanged.</p>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy || !name.trim() || name.trim() === initial) return;
          setBusy(true);
          setError('');
          try {
            await save(name.trim());
          } catch (error) {
            setError(message(error));
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="field">
          {label}
          <input
            value={name}
            maxLength={100}
            required
            disabled={busy}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <Button type="submit" disabled={busy || !name.trim() || name.trim() === initial}>
          Save display name
        </Button>
      </form>
      <FormError error={error} />
    </details>
  );
}
