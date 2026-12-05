import { useEffect, useRef, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { ConfigPair, EnvironmentPlatformDraft } from '../../contracts.js';
import type { Environment } from '../../environments.js';
import { type consoleApi, download, message } from '../api.js';
import { FormError } from '../forms/FormError.js';
import { ConfigEditor } from './ConfigEditor.js';
import { EnvironmentComparison } from './EnvironmentComparison.js';
import { EnvironmentPromotion } from './EnvironmentPromotion.js';

export function EnvironmentPlatform({
  api,
  path,
  allowed,
  sharedConfig,
  canEdit,
  preferredEnvironment,
  onEnvironmentChange,
}: {
  api: ReturnType<typeof consoleApi>;
  path: string;
  allowed: Environment[];
  sharedConfig: ConfigPair;
  canEdit: boolean;
  preferredEnvironment?: string;
  onEnvironmentChange?: (environment: string) => void;
}) {
  const [localEnvironment, setEnvironment] = useState<Environment | ''>(allowed[0] ?? '');
  const environment = allowed.find((item) => item === preferredEnvironment) ?? localEnvironment;
  const [draft, setDraft] = useState<EnvironmentPlatformDraft | null>();
  const [error, setError] = useState('');
  const [review, setReview] = useState<{
    digest: string | null;
    review: { status: string; requestedBy: string; decidedBy?: string } | null;
    canRequest: boolean;
    canDecide: boolean;
  }>();
  const [reviewBusy, setReviewBusy] = useState(false);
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
  useEffect(() => {
    if (!environment || !draft) {
      setReview(undefined);
      return;
    }
    let active = true;
    setReview(undefined);
    api<NonNullable<typeof review>>(endpoint + '/review').then(
      (value) => {
        if (active) setReview(value);
      },
      (error) => {
        if (active) setError(message(error));
      },
    );
    return () => {
      active = false;
    };
  }, [api, endpoint, environment, draft, reload]);

  async function decide(action: 'request' | 'approve' | 'reject') {
    if (!review?.digest || reviewBusy) return;
    if (
      !window.confirm(
        'Confirm ' + action + ' for this exact platform revision? No deployment will occur.',
      )
    )
      return;
    const current = generation.current;
    setReviewBusy(true);
    setError('');
    try {
      await api(endpoint + '/review', 'POST', { digest: review.digest, action });
      if (generation.current === current) setReload((value) => value + 1);
    } catch (error) {
      if (generation.current === current) setError(message(error));
    } finally {
      setReviewBusy(false);
    }
  }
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
            const selected = allowed.find((item) => item === event.target.value) ?? '';
            setEnvironment(selected);
            onEnvironmentChange?.(selected);
          }}
        >
          {allowed.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </label>
      {!environment && <p>No granted platform environments.</p>}
      <EnvironmentComparison api={api} path={path} allowed={allowed} />
      {canEdit && allowed.length > 1 && environment && draft !== undefined && (
        <EnvironmentPromotion
          key={environment + '/' + (draft?.revision ?? 0)}
          api={api}
          path={path}
          allowed={allowed}
          target={environment}
          targetRevision={draft?.revision ?? 0}
          onSaved={() => setReload((value) => value + 1)}
        />
      )}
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
          {review && (
            <section className="panel">
              <h3>Deployment review</h3>
              <p>
                Approval applies only to this exact saved native configuration revision. It does not
                apply infrastructure or SDK drafts.
              </p>
              <p>Review: {review.review?.status ?? 'not requested'}</p>
              {review.digest && (
                <p style={{ overflowWrap: 'anywhere' }}>SHA-256: {review.digest}</p>
              )}
              {review.canRequest && (
                <Button type="button" disabled={reviewBusy} onClick={() => void decide('request')}>
                  Request independent review
                </Button>
              )}
              {review.canDecide && (
                <>
                  <Button
                    type="button"
                    disabled={reviewBusy}
                    onClick={() => void decide('approve')}
                  >
                    Approve revision
                  </Button>
                  <Button
                    type="button"
                    disabled={reviewBusy}
                    variant="outlined"
                    onClick={() => void decide('reject')}
                  >
                    Reject revision
                  </Button>
                </>
              )}
              {review.review?.status === 'approved' && (
                <Button
                  type="button"
                  disabled={reviewBusy}
                  onClick={async () => {
                    try {
                      download(
                        environment + '.approved-platform.json',
                        await api(endpoint + '/approved-export'),
                      );
                    } catch (error) {
                      setError(message(error));
                    }
                  }}
                >
                  Export approved platform revision
                </Button>
              )}
            </section>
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
