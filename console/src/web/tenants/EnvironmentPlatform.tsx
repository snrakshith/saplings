import { useEffect, useRef, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { ConfigPair, EnvironmentPlatformDraft } from '../../contracts.js';
import type { Environment } from '../../environments.js';
import { type consoleApi, download, message } from '../api.js';
import { FormError } from '../forms/FormError.js';
import { ConfigEditor } from './ConfigEditor.js';

export function EnvironmentPlatform({
  api,
  path,
  allowed,
  sharedConfig,
  canEdit,
}: {
  api: ReturnType<typeof consoleApi>;
  path: string;
  allowed: Environment[];
  sharedConfig: ConfigPair;
  canEdit: boolean;
}) {
  const [environment, setEnvironment] = useState<Environment | ''>(allowed[0] ?? '');
  const [draft, setDraft] = useState<EnvironmentPlatformDraft | null>();
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const generation = useRef(0);
  const endpoint = path + '/environments/' + environment + '/platform';
  useEffect(() => {
    if (!environment) return;
    let active = true;
    generation.current++;
    setDraft(undefined);
    setError('');
    api<{ draft: EnvironmentPlatformDraft | null }>(endpoint).then(
      (result) => {
        if (active) setDraft(result.draft);
      },
      (error) => {
        if (active) setError(message(error));
      },
    );
    return () => {
      active = false;
    };
  }, [api, endpoint, environment, reload]);
  const config = draft?.config ?? {
    kingsman: {
      ...sharedConfig.kingsman,
      metadata: { ...sharedConfig.kingsman.metadata, environment },
    },
    harbor: { ...sharedConfig.harbor, metadata: { ...sharedConfig.harbor.metadata, environment } },
  };
  return (
    <section className="panel">
      <h2>Environment platform drafts</h2>
      <p>
        Independent native realm and gateway documents. A new draft starts from the shared
        configuration for review; change environment-specific endpoints and references before
        saving. Saving does not deploy the configuration.
      </p>
      <label className="field">
        <span>Platform environment</span>
        <select
          aria-label="Platform environment"
          value={environment}
          onChange={(event) => {
            generation.current++;
            setDraft(undefined);
            setEnvironment(allowed.find((item) => item === event.target.value) ?? '');
          }}
        >
          {allowed.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </label>
      {!environment && <p>No granted platform environments.</p>}
      <FormError error={error} />
      {environment && (
        <Button type="button" variant="outlined" onClick={() => setReload((value) => value + 1)}>
          Reload platform draft
        </Button>
      )}
      {draft !== undefined && environment && (
        <>
          <p role="status">{draft ? 'Saved revision ' + draft.revision : 'Not saved'}</p>
          {canEdit && (
            <ConfigEditor
              key={environment + '/' + (draft?.revision ?? 0)}
              config={config as ConfigPair}
              save={async (config) => {
                const current = generation.current;
                const updated = await api<EnvironmentPlatformDraft>(endpoint, 'PUT', {
                  revision: draft?.revision ?? 0,
                  config,
                });
                if (generation.current === current) setDraft(updated);
              }}
            />
          )}
          {draft && (
            <Button
              type="button"
              onClick={() =>
                download(environment + '.platform-draft.json', { environment, ...draft })
              }
            >
              Export environment platform draft
            </Button>
          )}
        </>
      )}
    </section>
  );
}
