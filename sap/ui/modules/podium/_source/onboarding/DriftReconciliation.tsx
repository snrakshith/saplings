import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { OnboardingEvidence } from '@saplings/types/console';
import { domains, type DomainId, type TenantSetup } from '../../onboarding.js';
import type { Environment } from '../../environments.js';
import { type consoleApi } from '../api.js';

export function DriftReconciliation({
  api,
  path,
  environment,
  drafts,
}: {
  api: ReturnType<typeof consoleApi>;
  path: string;
  environment: Environment;
  drafts: TenantSetup;
}) {
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<
    Partial<Record<DomainId, OnboardingEvidence | 'unavailable' | 'missing'>>
  >({});
  async function reconcile() {
    const credential = token;
    setToken('');
    setBusy(true);
    setResults({});
    try {
      for (const id of Object.keys(domains) as DomainId[]) {
        const draft = drafts[id];
        if (!draft) {
          setResults((old) => ({ ...old, [id]: 'missing' }));
          continue;
        }
        try {
          const response = await api<{ evidence: OnboardingEvidence }>(
            path + '/services/operations/onboarding',
            'POST',
            { domain: id, action: 'verify', revision: draft.revision },
            credential,
            environment,
          );
          setResults((old) => ({ ...old, [id]: response.evidence }));
        } catch {
          setResults((old) => ({ ...old, [id]: 'unavailable' }));
        }
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Environment drift reconciliation">
      <h3>Reconcile all SDK domains</h3>
      <p>
        Read-only comparison against saved revisions. Unknown, unavailable or untested fields are
        not treated as matching.
      </p>
      <label className="field">
        Application operator token
        <input
          type="password"
          autoComplete="off"
          value={token}
          onChange={(event) => setToken(event.target.value)}
        />
      </label>
      <Button type="button" disabled={busy || !token.trim()} onClick={() => void reconcile()}>
        Inspect all eleven domains
      </Button>
      <ul>
        {Object.entries(results).map(([id, evidence]) => (
          <li key={id}>
            {domains[id as DomainId].title}:{' '}
            {typeof evidence === 'string'
              ? evidence
              : (evidence?.drift === null
                  ? 'Unknown drift'
                  : evidence?.drift
                    ? 'Drift detected'
                    : 'Compared fields match') +
                ' — ' +
                evidence?.detail +
                ' (revision ' +
                evidence?.revision +
                ', observed ' +
                new Date(evidence?.observedAt ?? 0).toISOString() +
                ')'}
          </li>
        ))}
      </ul>
    </section>
  );
}
