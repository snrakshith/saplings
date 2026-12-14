import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message, parseJson } from '../../api.js';
import type { ConfigDescriptor } from './ConfigGovernance.js';
import type { Request } from './RemoteConfig.js';

export function TypedConfigEditor({
  descriptor,
  json,
  onChange,
  request,
  url,
  revision,
  disabled,
  onBusy,
}: {
  descriptor: ConfigDescriptor;
  json: string;
  onChange: (value: string) => void;
  request: Request;
  url: string;
  revision: number;
  disabled: boolean;
  onBusy: (busy: boolean) => void;
}) {
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const schema = descriptor.schema;
  let value: Record<string, unknown>;
  try {
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      throw Error('Expected object');
    value = parsed;
  } catch {
    return <p>Fix the draft JSON to enable the typed editor.</p>;
  }
  function update(key: string, next: unknown) {
    const changed = { ...value };
    if (next === undefined) delete changed[key];
    else changed[key] = next;
    onChange(JSON.stringify(changed, null, 2));
    setError('');
    setNotice('');
  }
  return (
    <fieldset disabled={disabled || busy}>
      <legend>Schema validation and typed editor</legend>
      {schema &&
        Object.entries(schema.fields).map(([key, rule]) => {
          const current = value[key];
          const valid = current === undefined ? !rule.required : typeof current === rule.type;
          return (
            <div key={key} className="field">
              <label>
                {key} ({rule.type}
                {rule.required ? ', required' : ''})
                {rule.type === 'boolean' ? (
                  <select
                    value={typeof current === 'boolean' ? String(current) : ''}
                    onChange={(e) =>
                      update(key, e.target.value === '' ? undefined : e.target.value === 'true')
                    }
                  >
                    <option value="">Unset</option>
                    <option value="true">True</option>
                    <option value="false">False</option>
                  </select>
                ) : (
                  <input
                    type={rule.type === 'number' ? 'number' : 'text'}
                    step={rule.type === 'number' ? 'any' : undefined}
                    value={typeof current === rule.type ? String(current) : ''}
                    onChange={(e) =>
                      update(
                        key,
                        rule.type === 'number'
                          ? e.target.value === ''
                            ? undefined
                            : e.target.valueAsNumber
                          : e.target.value,
                      )
                    }
                  />
                )}
              </label>
              {!valid && (
                <p role="alert">
                  {current === undefined
                    ? 'Required field: '
                    : 'Expected ' + rule.type + ' for field: '}
                  {key}
                </p>
              )}
              {!rule.required && (
                <Button type="button" onClick={() => update(key, undefined)}>
                  Unset {key}
                </Button>
              )}
            </div>
          );
        })}
      {schema &&
        Object.keys(value)
          .filter((key) => !Object.hasOwn(schema.fields, key))
          .map((key) => (
            <p role="alert" key={key}>
              Unknown configuration field: {key}
            </p>
          ))}
      <Button
        type="button"
        onClick={() =>
          void (async () => {
            setBusy(true);
            onBusy(true);
            setError('');
            setNotice('');
            try {
              const result = await request<{ valid: boolean; schemaVersion: number | null }>(url, {
                action: 'validate-draft',
                revision,
                value: parseJson(json, 'Config'),
              });
              setNotice(
                result.valid
                  ? 'Validated against registered schema ' +
                      (result.schemaVersion ?? '(host validator)')
                  : 'Validation failed.',
              );
            } catch (e) {
              setError(message(e));
            } finally {
              setBusy(false);
              onBusy(false);
            }
          })()
        }
      >
        Validate draft without saving
      </Button>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </fieldset>
  );
}
