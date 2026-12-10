import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { EnvironmentPlatformDraft } from '../../../contracts.js';
import type { Environment } from '../../../environments.js';
import { type consoleApi, message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';
import { ConfigEditor } from './ConfigEditor.js';

type ApprovedSource = {
  digest: string;
  draft: EnvironmentPlatformDraft;
};

export function EnvironmentPromotion({
  api,
  path,
  allowed,
  target,
  targetRevision,
  onSaved,
}: {
  api: ReturnType<typeof consoleApi>;
  path: string;
  allowed: Environment[];
  target: Environment;
  targetRevision: number;
  onSaved: () => void;
}) {
  const sources = allowed.filter((item) => item !== target);
  const [source, setSource] = useState<Environment | ''>(sources[0] ?? '');
  const [approved, setApproved] = useState<ApprovedSource>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const config = approved && {
    kingsman: {
      ...approved.draft.config.kingsman,
      metadata: { ...approved.draft.config.kingsman.metadata, environment: target },
    },
    harbor: {
      ...approved.draft.config.harbor,
      metadata: { ...approved.draft.config.harbor.metadata, environment: target },
    },
  };

  return (
    <details className="panel">
      <summary>Promote an approved platform revision</summary>
      <p>
        Prepare a new {target} draft from an approved source. Review environment-specific endpoints
        and secret references before saving. The target requires its own independent review; nothing
        is deployed or automatically approved.
      </p>
      <label className="field">
        Approved source environment
        <select
          value={source}
          disabled={busy}
          onChange={(event) => {
            setSource(sources.find((item) => item === event.target.value) ?? '');
            setApproved(undefined);
            setError('');
          }}
        >
          {sources.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </label>
      <Button
        type="button"
        disabled={busy || !source}
        onClick={async () => {
          setBusy(true);
          setError('');
          setApproved(undefined);
          try {
            setApproved(
              await api<ApprovedSource>(
                path + '/environments/' + source + '/platform/approved-export',
              ),
            );
          } catch (cause) {
            setError(message(cause));
          } finally {
            setBusy(false);
          }
        }}
      >
        Prepare approved source
      </Button>
      <FormError error={error} />
      {approved && config && (
        <>
          <p>
            Source revision {approved.draft.revision} · target revision {targetRevision}
          </p>
          <ConfigEditor
            key={approved.digest}
            config={config}
            save={async (edited) => {
              if (!window.confirm('Save a new unapproved target draft?')) return;
              await api(path + '/environments/' + target + '/platform/promote', 'POST', {
                source,
                sourceDigest: approved.digest,
                targetRevision,
                config: edited,
              });
              setApproved(undefined);
              onSaved();
            }}
          />
        </>
      )}
    </details>
  );
}
