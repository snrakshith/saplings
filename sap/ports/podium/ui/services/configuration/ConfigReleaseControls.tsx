import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message, parseJson } from '../../api.js';
import type { Request } from './RemoteConfig.js';

export type ConfigRelease = {
  requestId: string;
  state: 'pending' | 'completed' | 'cancelled' | 'halted' | 'blocked';
  due: number;
  revision: number;
  expectedLatest: number;
  expectedPublished: number | null;
  nextStage: number;
  stages: { at: number; percentage: number }[];
  reason?: string;
};
export type ReleaseEvent = {
  id: string;
  key: string;
  revision: number;
  actorId: string;
  action: string;
  digest: string;
  at: string;
  scope: { tenantId: string; projectId: string; environment: string };
};

export function ConfigReleaseControls({
  request,
  url,
  revision,
  published,
  submitted,
  flag,
  archived,
  release,
  events,
  timelineNext,
  safety,
  prior,
  disabled,
  onBusy,
  onChanged,
}: {
  request: Request;
  url: string;
  revision: number;
  published: number | null;
  submitted: boolean;
  flag: boolean;
  archived: boolean;
  release?: ConfigRelease | null;
  events: ReleaseEvent[];
  prior: number[];
  timelineNext?: number | null;
  safety: { revision: number; digest: string; certified: boolean }[];
  disabled: boolean;
  onBusy: (busy: boolean) => void;
  onChanged: () => Promise<void>;
}) {
  const [due, setDue] = useState('');
  const [stages, setStages] = useState('[]');
  const [rollback, setRollback] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');
  const [certification, setCertification] = useState('');
  const [consumer, setConsumer] = useState('');
  const [olderEvents, setOlderEvents] = useState<ReleaseEvent[]>([]);
  const [cursor, setCursor] = useState(timelineNext);
  const selectedSafety = safety.find((item) => item.revision === Number(certification));
  async function run(action: string, extra: Record<string, unknown> = {}) {
    onBusy(true);
    setError('');
    try {
      await request(url, { action, revision, ...extra });
      setConfirm(false);
      setOlderEvents([]);
      setCursor(undefined);
      await onChanged();
    } catch (cause) {
      setError(message(cause));
    } finally {
      onBusy(false);
    }
  }
  const pending = release?.state === 'pending';
  const certifiedPrior = prior.filter((number) =>
    safety.some((item) => item.revision === number && item.certified),
  );
  return (
    <section aria-label="Configuration release controls">
      <h3>Scheduled and emergency releases</h3>
      {error && <p role="alert">{error}</p>}
      {release && (
        <p role="status">
          Release {release.state} · revision {release.expectedLatest} · stage {release.nextStage} of{' '}
          {release.stages.length}
          {pending && ' · next execution ' + new Date(release.due).toISOString()}
          {release.reason && ' · ' + release.reason}
        </p>
      )}
      {archived && <p role="status">Archived — disabled publication and history retained.</p>}
      <fieldset disabled={disabled || archived}>
        {submitted && !pending && (
          <>
            <p>Scheduling requires a host-configured authorization resolver and worker.</p>
            <label className="field">
              Publish at (local time)
              <input
                type="datetime-local"
                value={due}
                onChange={(event) => setDue(event.target.value)}
              />
            </label>
            {flag && (
              <label className="field">
                Additional stages (JSON array of epoch milliseconds and percentages)
                <textarea
                  rows={3}
                  value={stages}
                  onChange={(event) => setStages(event.target.value)}
                />
              </label>
            )}
            <Button
              type="button"
              disabled={!due}
              onClick={() => {
                try {
                  const at = new Date(due).getTime();
                  if (!Number.isFinite(at) || at <= Date.now())
                    throw new Error('Choose a future publication time.');
                  const plan = flag ? parseJson(stages, 'Stages') : [];
                  if (!Array.isArray(plan)) throw new Error('Stages must be an array.');
                  void run('schedule', { due: at, ...(plan.length ? { stages: plan } : {}) });
                } catch (cause) {
                  setError(message(cause));
                }
              }}
            >
              Approve and schedule
            </Button>
          </>
        )}
        {pending && release && (
          <>
            {submitted && (
              <Button
                type="button"
                onClick={() => void run('cancel-release', { requestId: release.requestId })}
              >
                Cancel scheduled publication
              </Button>
            )}
            <Button
              type="button"
              onClick={() => void run('halt-release', { requestId: release.requestId })}
            >
              Halt future rollout stages
            </Button>
          </>
        )}
        {published !== null && (
          <>
            <label>
              <input
                type="checkbox"
                checked={confirm}
                onChange={(event) => setConfirm(event.target.checked)}
              />{' '}
              Confirm emergency publication bypasses normal review and halts active releases
            </label>
            {flag && (
              <Button
                type="button"
                disabled={!confirm}
                onClick={() => void run('emergency-disable', { expectedPublished: published })}
              >
                Emergency disable
              </Button>
            )}
            {flag && (
              <Button
                type="button"
                disabled={!confirm || pending || submitted}
                onClick={() => void run('archive-flag')}
              >
                Archive disabled flag (reference check required)
              </Button>
            )}
            <label className="field">
              Safety review revision
              <select
                value={certification}
                onChange={(event) => setCertification(event.target.value)}
              >
                <option value="">Choose revision for independent safety review</option>
                {safety.map((item) => (
                  <option key={item.revision} value={item.revision}>
                    {item.revision} · {item.certified ? 'certified' : 'not certified'}
                  </option>
                ))}
              </select>
            </label>
            {selectedSafety && <code>{selectedSafety.digest}</code>}
            <Button
              type="button"
              disabled={!confirm || !selectedSafety || selectedSafety.certified}
              onClick={() =>
                selectedSafety &&
                void run('certify-safe', {
                  revision: selectedSafety.revision,
                  digest: selectedSafety.digest,
                })
              }
            >
              Certify reviewed safe revision
            </Button>
            <Button
              type="button"
              disabled={!confirm || !selectedSafety?.certified}
              onClick={() =>
                selectedSafety &&
                void run('revoke-safe', {
                  revision: selectedSafety.revision,
                  digest: selectedSafety.digest,
                })
              }
            >
              Revoke safety certification
            </Button>
            {flag && (
              <>
                <label className="field">
                  Managed consumer ID
                  <input
                    value={consumer}
                    maxLength={128}
                    onChange={(event) => setConsumer(event.target.value)}
                  />
                </label>
                <Button
                  type="button"
                  disabled={!consumer.trim()}
                  onClick={() => void run('set-flag-reference', { consumer, present: true })}
                >
                  Register flag consumer
                </Button>
                <Button
                  type="button"
                  disabled={!confirm || !consumer.trim()}
                  onClick={() => void run('set-flag-reference', { consumer, present: false })}
                >
                  Remove flag consumer
                </Button>
              </>
            )}
            <label className="field">
              Certified safe prior revision
              <select value={rollback} onChange={(event) => setRollback(event.target.value)}>
                <option value="">Choose revision</option>
                {certifiedPrior.map((number) => (
                  <option key={number} value={number}>
                    {number}
                  </option>
                ))}
              </select>
            </label>
            <Button
              type="button"
              disabled={!confirm || !certifiedPrior.includes(Number(rollback))}
              onClick={() =>
                void run('emergency-rollback', {
                  expectedPublished: published,
                  from: Number(rollback),
                })
              }
            >
              Emergency rollback
            </Button>
          </>
        )}
      </fieldset>
      <h4>Configuration lifecycle audit timeline</h4>
      <ul>
        {[
          ...events,
          ...olderEvents.filter((event) => !events.some((item) => item.id === event.id)),
        ].map((event) => (
          <li key={event.id}>
            Revision {event.revision} · {event.action} · {event.actorId} · {event.at}
            <div>
              {event.scope.projectId} / {event.scope.tenantId} / {event.scope.environment}
            </div>
            <code>{event.digest}</code>
          </li>
        ))}
      </ul>
      {(cursor ?? timelineNext) && (
        <Button
          type="button"
          disabled={disabled}
          onClick={async () => {
            onBusy(true);
            setError('');
            try {
              const page = await request<{ events: ReleaseEvent[]; next: number | null }>(url, {
                action: 'timeline',
                revision,
                before: cursor ?? timelineNext,
              });
              setOlderEvents((previous) => [...previous, ...page.events]);
              setCursor(page.next ?? 0);
            } catch (cause) {
              setError(message(cause));
            } finally {
              onBusy(false);
            }
          }}
        >
          Load older lifecycle events
        </Button>
      )}
    </section>
  );
}

export function TargetRuleEditor({
  draft,
  updateDraft,
  disabled,
  attributes,
}: {
  draft: string;
  updateDraft: (value: string) => void;
  disabled: boolean;
  attributes: Record<string, 'string' | 'number' | 'boolean'>;
}) {
  const [attribute, setAttribute] = useState(Object.keys(attributes)[0] ?? '');
  const [equals, setEquals] = useState('"pro"');
  const [cohort, setCohort] = useState('');
  const [effect, setEffect] = useState<'allow' | 'deny'>('allow');
  const [error, setError] = useState('');
  function mutate(remove?: number) {
    setError('');
    try {
      const parsed = parseJson(draft, 'Draft');
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
        throw new Error('Draft must be an object.');
      const data = parsed as Record<string, unknown>;
      const rules = data.rules ?? [];
      if (!Array.isArray(rules)) throw new Error('Rules must be an array.');
      if (remove !== undefined) {
        updateDraft(
          JSON.stringify({ ...data, rules: rules.filter((_, index) => index !== remove) }, null, 2),
        );
        return;
      }
      const value = parseJson(equals, 'Equals value');
      if (
        !Object.hasOwn(attributes, attribute) ||
        typeof value !== attributes[attribute] ||
        !/^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$/.test(attribute) ||
        ['constructor', 'prototype', '__proto__'].includes(attribute) ||
        !['string', 'number', 'boolean'].includes(typeof value) ||
        (typeof value === 'number' && !Number.isFinite(value)) ||
        rules.length >= 20
      )
        throw new Error(
          'Use a supported attribute identifier, scalar equality and at most 20 rules.',
        );
      updateDraft(
        JSON.stringify(
          { ...data, rules: [...rules, { attribute, equals: value, effect }] },
          null,
          2,
        ),
      );
    } catch (cause) {
      setError(message(cause));
    }
  }
  function bindCohort() {
    setError('');
    try {
      const parsed = parseJson(draft, 'Draft');
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
        throw new Error('Draft must be an object.');
      const value = { ...parsed } as Record<string, unknown>;
      if (cohort && !/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(cohort))
        throw new Error('Invalid Miner cohort ID.');
      if (cohort) value.cohort = cohort;
      else delete value.cohort;
      updateDraft(JSON.stringify(value, null, 2));
    } catch (cause) {
      setError(message(cause));
    }
  }
  let rows: unknown[] = [];
  try {
    const value = JSON.parse(draft);
    if (Array.isArray(value?.rules)) rows = value.rules;
  } catch {
    /* Draft may be mid-edit. */
  }
  return (
    <fieldset disabled={disabled}>
      <legend>Targeting rule editor (draft only)</legend>
      <p>
        Equality matches a string, number or boolean attribute. Deny takes precedence. Save and
        submit for review.
      </p>
      {error && <p role="alert">{error}</p>}
      <ul>
        {rows.map((rule, index) => (
          <li key={index}>
            <code>{JSON.stringify(rule)}</code>
            <Button type="button" onClick={() => mutate(index)}>
              Remove rule
            </Button>
          </li>
        ))}
      </ul>
      <label className="field">
        Attribute
        <select value={attribute} onChange={(event) => setAttribute(event.target.value)}>
          {Object.entries(attributes).map(([key, type]) => (
            <option key={key} value={key}>
              {key} ({type})
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Equals (JSON scalar)
        <input value={equals} onChange={(event) => setEquals(event.target.value)} />
      </label>
      <label className="field">
        Effect
        <select
          value={effect}
          onChange={(event) => setEffect(event.target.value === 'deny' ? 'deny' : 'allow')}
        >
          <option value="allow">Allow</option>
          <option value="deny">Deny</option>
        </select>
      </label>
      <Button type="button" onClick={() => mutate()}>
        Add equality rule
      </Button>
      <label className="field">
        Canonical Miner cohort ID (empty clears)
        <input value={cohort} maxLength={128} onChange={(event) => setCohort(event.target.value)} />
      </label>
      <Button type="button" onClick={bindCohort}>
        Set draft cohort binding
      </Button>
    </fieldset>
  );
}
