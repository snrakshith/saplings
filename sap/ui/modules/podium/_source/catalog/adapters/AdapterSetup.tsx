import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { download, message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';
import { adapterPlan, type AdapterSetup as Setup } from '../adapter-plan.js';

export function AdapterSetup({ setup }: { setup: Setup }) {
  const [environment, setEnvironment] = useState('development');
  const [bindings, setBindings] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        setError('');
        try {
          download(
            setup.id + '-' + environment + '.adapter-plan.json',
            adapterPlan(setup, environment, bindings),
          );
        } catch (error) {
          setError(message(error));
        }
      }}
    >
      <h3>Adapter configuration plan</h3>
      <p>
        Enter binding references only (env:VARIABLE or host:binding). Never enter credentials. This
        exports a host-wiring draft, not an installed or connected provider.
      </p>
      <label className="field">
        Environment
        <select value={environment} onChange={(event) => setEnvironment(event.target.value)}>
          {['development', 'staging', 'production', 'test'].map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </label>
      {setup.requiredBindings.map((key) => (
        <label className="field" key={key}>
          {key}
          <input
            required
            maxLength={85}
            value={bindings[key] ?? ''}
            placeholder="host:binding"
            onChange={(event) =>
              setBindings((current) => ({ ...current, [key]: event.target.value }))
            }
          />
        </label>
      ))}
      <FormError error={error} />
      <Button type="submit">Download adapter configuration plan</Button>
    </form>
  );
}
