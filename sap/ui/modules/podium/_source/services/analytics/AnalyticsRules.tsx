import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message } from '../../api.js';
import type { Inventory } from '../miner-model.js';
import type { Request } from '../configuration/RemoteConfig.js';
import { downloadAnalytics } from '../download-analytics.js';

type Status = { at: number; status: string; value?: number; from?: number; to?: number };
type Rule = {
  id: string;
  revision: number;
  reportId: string;
  kind: 'alert' | 'subscription';
  days: number;
  everyHours: number;
  threshold?: number;
  direction?: 'above' | 'below';
  nextAt?: number;
  last?: Status;
};
const blank = (): Rule => ({
  id: '',
  revision: 0,
  reportId: '',
  kind: 'subscription',
  days: 7,
  everyHours: 24,
  threshold: 100,
  direction: 'above',
});
export function AnalyticsRules({ request, inventory }: { request: Request; inventory: Inventory }) {
  const [rules, setRules] = useState<Rule[]>([]);
  const [draft, setDraft] = useState<Rule>(blank);
  const [checks, setChecks] = useState<Record<string, Status>>({});
  const [history, setHistory] = useState<{
    rule: string;
    items: {
      id: string;
      reportId: string;
      generatedAt: number;
      range: { from: number; to: number };
    }[];
  }>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  async function run(task: () => Promise<void>) {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await task();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel" aria-label="Analytics rules">
      <h2>Alerts and scheduled subscriptions</h2>
      <p>
        Scheduled checks run in the durable Starter worker. Results are retained as bounded
        immutable snapshots, subject to privacy deletion and retention. Inbox notifications are
        queued automatically; email and webhook destinations require host configuration. Manual
        checks do not change the schedule.
      </p>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <Button
        disabled={busy}
        onClick={() =>
          void run(async () =>
            setRules(
              (await request<{ rules: Rule[] }>('/miner', { action: 'workspace-list' })).rules,
            ),
          )
        }
      >
        Refresh analytics rules
      </Button>
      <form
        className="feature-form"
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            const next = await request<{ rules: Rule[] }>('/miner', {
              action: 'workspace-save-rule',
              rule: draft,
              revision: draft.revision,
            });
            setRules(next.rules);
            setDraft(next.rules.find((item) => item.id === draft.id) ?? draft);
            setNotice('Analytics rule saved.');
          });
        }}
      >
        <fieldset disabled={busy}>
          <div className="fields">
            <label className="field">
              Rule ID
              <input
                required
                value={draft.id}
                readOnly={draft.revision > 0}
                onChange={(event) => setDraft({ ...draft, id: event.target.value })}
              />
            </label>
            <label className="field">
              Rule type
              <select
                value={draft.kind}
                onChange={(event) =>
                  setDraft({ ...draft, kind: event.target.value as Rule['kind'], reportId: '' })
                }
              >
                <option value="subscription">Scheduled report check</option>
                <option value="alert">Metric threshold</option>
              </select>
            </label>
            <label className="field">
              Saved insight
              <select
                required
                value={draft.reportId}
                onChange={(event) => setDraft({ ...draft, reportId: event.target.value })}
              >
                <option value="">Select report</option>
                {inventory.reports
                  .filter((report) => draft.kind !== 'alert' || report.type === 'multi-trend')
                  .map((report) => (
                    <option key={String(report.id)}>{String(report.id)}</option>
                  ))}
              </select>
            </label>
            <label className="field">
              Complete UTC days
              <input
                type="number"
                min={1}
                max={90}
                required
                value={draft.days}
                onChange={(event) => setDraft({ ...draft, days: Number(event.target.value) })}
              />
            </label>
            <label className="field">
              Run every hours
              <input
                type="number"
                min={1}
                max={168}
                required
                value={draft.everyHours}
                onChange={(event) => setDraft({ ...draft, everyHours: Number(event.target.value) })}
              />
            </label>
            {draft.kind === 'alert' && (
              <>
                <label className="field">
                  Threshold direction
                  <select
                    value={draft.direction ?? 'above'}
                    onChange={(event) =>
                      setDraft({ ...draft, direction: event.target.value as 'above' | 'below' })
                    }
                  >
                    <option value="above">Above</option>
                    <option value="below">Below</option>
                  </select>
                </label>
                <label className="field">
                  Threshold
                  <input
                    type="number"
                    min={0}
                    step="any"
                    required
                    value={draft.threshold ?? 100}
                    onChange={(event) =>
                      setDraft({ ...draft, threshold: Number(event.target.value) })
                    }
                  />
                </label>
                <p>Alerts evaluate the first series on the latest complete UTC day.</p>
              </>
            )}
          </div>
          <div className="actions">
            <Button type="submit">Save analytics rule</Button>
            <Button type="button" variant="outlined" onClick={() => setDraft(blank())}>
              New rule
            </Button>
          </div>
        </fieldset>
      </form>
      {history && (
        <section>
          <h3>Scheduled snapshots: {history.rule}</h3>
          {!history.items.length && <p>No retained snapshots.</p>}
          {history.items.map((item) => (
            <div key={item.id} className="actions">
              <span>
                {item.reportId} · {new Date(item.generatedAt).toISOString()}
              </span>
              <Button
                disabled={busy}
                onClick={() =>
                  void run(async () =>
                    downloadAnalytics(
                      'miner-scheduled-report.json',
                      await request('/miner', {
                        action: 'workspace-read-subscription',
                        id: history.rule,
                        snapshotId: item.id,
                      }),
                    ),
                  )
                }
              >
                Download snapshot
              </Button>
            </div>
          ))}
        </section>
      )}
      <ul className="rows feature-inventory">
        {rules.map((rule) => (
          <li key={rule.id}>
            <div>
              <strong>{rule.id}</strong>
              <p>
                {rule.kind} · {rule.reportId} · every {rule.everyHours} hours
              </p>
              <p>
                Next: {rule.nextAt ? new Date(rule.nextAt).toISOString() : 'Not scheduled'} · last:{' '}
                {rule.last?.status ?? 'Not run'}
              </p>
              {checks[rule.id] && (
                <p role="status">
                  Manual check: {checks[rule.id].status}
                  {checks[rule.id].value === undefined ? '' : ' · ' + checks[rule.id].value}
                </p>
              )}
            </div>
            <div className="actions">
              <Button
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const result = await request<Status>('/miner', {
                      action: 'workspace-check-rule',
                      id: rule.id,
                    });
                    setChecks((old) => ({ ...old, [rule.id]: result }));
                  })
                }
              >
                Check rule {rule.id}
              </Button>
              {rule.kind === 'subscription' && (
                <Button
                  disabled={busy}
                  variant="outlined"
                  onClick={() =>
                    void run(async () =>
                      setHistory({
                        rule: rule.id,
                        items: await request('/miner', {
                          action: 'workspace-list-snapshots',
                          id: rule.id,
                        }),
                      }),
                    )
                  }
                >
                  Snapshot history {rule.id}
                </Button>
              )}
              {rule.last?.status === 'ready' && (
                <Button
                  disabled={busy}
                  variant="outlined"
                  onClick={() =>
                    void run(async () => {
                      const snapshot = await request('/miner', {
                        action: 'workspace-read-subscription',
                        id: rule.id,
                      });
                      downloadAnalytics('miner-scheduled-report.json', snapshot);
                    })
                  }
                >
                  Download scheduled report {rule.id}
                </Button>
              )}
              <Button disabled={busy} variant="outlined" onClick={() => setDraft(rule)}>
                Edit rule {rule.id}
              </Button>
              <Button
                disabled={busy}
                variant="text"
                onClick={() => {
                  if (window.confirm('Delete this analytics rule?'))
                    void run(async () => {
                      setRules(
                        (
                          await request<{ rules: Rule[] }>('/miner', {
                            action: 'workspace-delete-rule',
                            id: rule.id,
                            revision: rule.revision,
                          })
                        ).rules,
                      );
                      setDraft(blank());
                    });
                }}
              >
                Delete rule {rule.id}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
