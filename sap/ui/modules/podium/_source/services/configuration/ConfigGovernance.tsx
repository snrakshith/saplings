import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message, parseJson } from '../../api.js';
import type { Request } from './RemoteConfig.js';

type Schema = {
  version: number;
  namespace: 'public' | 'private';
  owner: string;
  fields: Record<string, { type: string; required: boolean }>;
};
export type ConfigDescriptor = {
  key: string;
  audience: string;
  schema: Schema | null;
  targetAttributes?: Record<string, 'string' | 'number' | 'boolean'>;
};

export function ConfigGovernance({
  request,
  url,
  descriptor,
  revision,
  disabled,
  importDraft,
  onBusy,
}: {
  request: Request;
  url: string;
  descriptor: ConfigDescriptor;
  revision: number;
  disabled: boolean;
  importDraft: (value: string) => void;
  onBusy: (value: boolean) => void;
}) {
  const [query, setQuery] = useState('');
  const [paths, setPaths] = useState<string[][]>();
  const [snapshot, setSnapshot] = useState('');
  const [subject, setSubject] = useState('fixture-user-1');
  const [version, setVersion] = useState('1.0.0');
  const [traits, setTraits] = useState('{}');
  const [preview, setPreview] = useState<{ enabled: boolean; reason: string }>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  async function run(task: () => Promise<void>) {
    setBusy(true);
    onBusy(true);
    setError('');
    setNotice('');
    try {
      await task();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }
  return (
    <section aria-label="Configuration governance">
      <h3>Configuration governance</h3>
      {descriptor.schema ? (
        <>
          <p>
            {descriptor.schema.namespace} namespace · owner {descriptor.schema.owner} · schema v
            {descriptor.schema.version}
          </p>
          <ul>
            {Object.entries(descriptor.schema.fields).map(([field, rule]) => (
              <li key={field}>
                {field}: {rule.type}
                {rule.required ? ' (required)' : ' (optional)'}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p>Document uses a host-registered validator.</p>
      )}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <fieldset disabled={busy || disabled}>
        <legend>Stored revision {revision || 'none'}</legend>
        <label className="field">
          Find configuration keys
          <input
            value={query}
            maxLength={64}
            onChange={(event) => {
              setQuery(event.target.value);
              setPaths(undefined);
            }}
          />
        </label>
        <Button
          type="button"
          disabled={!revision || !query.trim()}
          onClick={() =>
            void run(async () => {
              setPaths(await request<string[][]>(url, { action: 'search', revision, query }));
            })
          }
        >
          Search stored keys
        </Button>
        {paths && (
          <ul>
            {paths.length ? (
              paths.map((path) => <li key={JSON.stringify(path)}>{path.join(' / ')}</li>)
            ) : (
              <li>No matching keys.</li>
            )}
          </ul>
        )}
        <Button
          type="button"
          disabled={!revision}
          onClick={() =>
            void run(async () => {
              setSnapshot(
                JSON.stringify(await request(url, { action: 'export', revision }), null, 2),
              );
              setNotice('Snapshot prepared. Treat private configuration as sensitive.');
            })
          }
        >
          Export snapshot
        </Button>
        <label className="field">
          Snapshot JSON
          <textarea
            rows={5}
            value={snapshot}
            onChange={(event) => setSnapshot(event.target.value)}
          />
        </label>
        <Button
          type="button"
          disabled={!snapshot.trim()}
          onClick={() =>
            void run(async () => {
              const result = await request<{
                value: Record<string, unknown>;
                requiresReview: boolean;
              }>(url, {
                action: 'review-import',
                revision,
                snapshot: parseJson(snapshot, 'Snapshot'),
              });
              importDraft(JSON.stringify(result.value, null, 2));
              setNotice(
                'Import validated. Review the draft JSON, save it, then submit for normal approval.',
              );
            })
          }
        >
          Review import into editor
        </Button>
      </fieldset>
      {descriptor.key === 'feature-rollout' && (
        <fieldset disabled={busy || disabled || !revision}>
          <legend>Rollout fixture preview (no mutation)</legend>
          <label className="field">
            Fixture subject
            <input
              value={subject}
              maxLength={128}
              onChange={(event) => {
                setSubject(event.target.value);
                setPreview(undefined);
              }}
            />
          </label>
          <label className="field">
            Application version
            <input
              value={version}
              onChange={(event) => {
                setVersion(event.target.value);
                setPreview(undefined);
              }}
            />
          </label>
          <label className="field">
            Fixture attributes JSON
            <textarea
              rows={3}
              value={traits}
              onChange={(event) => {
                setTraits(event.target.value);
                setPreview(undefined);
              }}
            />
          </label>
          <Button
            type="button"
            onClick={() =>
              void run(async () => {
                setPreview(undefined);
                setPreview(
                  await request<{ enabled: boolean; reason: string }>(url, {
                    action: 'preview-rollout',
                    revision,
                    subject,
                    version,
                    traits: parseJson(traits, 'Attributes'),
                  }),
                );
              })
            }
          >
            Evaluate stored rollout
          </Button>
          {preview && (
            <p role="status">
              {preview.enabled ? 'Enabled' : 'Disabled'} · {preview.reason}
            </p>
          )}
        </fieldset>
      )}
    </section>
  );
}
