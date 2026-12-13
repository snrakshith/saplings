import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { FormError } from '../../forms/FormError.js';
import { message } from '../../api.js';
type Request = <T>(endpoint: string, body?: unknown) => Promise<T>;
type Mapping = {
  planId: string;
  canonicalFeatures: string[];
  features: string[];
  revision: string | null;
  pending: null | { id: string; features: string[]; effectiveAt: string };
};
export function PlanEntitlementMapping({ request }: { request: Request }) {
  const [planId, setPlanId] = useState(''),
    [state, setState] = useState<Mapping>(),
    [features, setFeatures] = useState<string[]>([]);
  const [effective, setEffective] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  async function inspect() {
    const row = await request<Mapping>('/operations/plan-entitlement-mapping', {
      action: 'inspect',
      planId,
    });
    setState(row);
    setFeatures(row.features.filter((value) => row.canonicalFeatures.includes(value)));
  }
  async function run(action: string) {
    setBusy(true);
    setError('');
    try {
      if (action === 'inspect') {
        await inspect();
        return;
      }
      if (!state || state.planId !== planId) return;
      await request(
        '/operations/plan-entitlement-mapping',
        action === 'schedule'
          ? {
              action,
              planId,
              features,
              expectedRevision: state.revision,
              effectiveAt: effective ? new Date(effective).toISOString() : new Date().toISOString(),
            }
          : { action, planId, proposalId: state.pending?.id },
      );
      await inspect();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel">
      <h4>Plan entitlement mapping</h4>
      <p>
        Only application-configured features are editable. Existing other features are preserved.
        Scheduled changes activate when the effective plan is next read; apply manually or discard a
        stale proposal if needed.
      </p>
      <label className="field">
        Plan ID
        <input
          required
          maxLength={200}
          disabled={busy}
          value={planId}
          onChange={(event) => {
            setPlanId(event.target.value);
            setState(undefined);
          }}
        />
      </label>
      <Button type="button" disabled={busy || !planId} onClick={() => void run('inspect')}>
        Load mapping
      </Button>
      {state && (
        <>
          <p>Current features: {state.features.join(', ') || 'None'}</p>
          {state.pending ? (
            <>
              <p>
                Pending: {state.pending.features.join(', ') || 'None'} · {state.pending.effectiveAt}
              </p>
              <Button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (window.confirm('Apply the due mapping?')) void run('apply');
                }}
              >
                Apply due mapping
              </Button>
              <Button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (window.confirm('Discard pending mapping?')) void run('discard');
                }}
              >
                Discard
              </Button>
            </>
          ) : (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (!busy && window.confirm('Schedule this feature mapping?')) void run('schedule');
              }}
            >
              <fieldset disabled={busy}>
                {state.canonicalFeatures.map((feature) => (
                  <label key={feature}>
                    <input
                      type="checkbox"
                      checked={features.includes(feature)}
                      onChange={(event) =>
                        setFeatures((old) =>
                          event.target.checked
                            ? [...old, feature]
                            : old.filter((value) => value !== feature),
                        )
                      }
                    />
                    {feature}
                  </label>
                ))}
                <label className="field">
                  Effective date (local time, blank for now)
                  <input
                    type="datetime-local"
                    value={effective}
                    onChange={(event) => setEffective(event.target.value)}
                  />
                </label>
                <Button type="submit">Schedule mapping</Button>
              </fieldset>
            </form>
          )}
        </>
      )}
      <FormError error={error} />
    </section>
  );
}
