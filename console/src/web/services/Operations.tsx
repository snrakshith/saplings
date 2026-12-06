import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { download, message } from '../api.js';
import { GroundedDeveloperAssistant } from './GroundedDeveloperAssistant.js';
import type { consoleApi } from '../api.js';
import { LiveAI } from './LiveAI.js';
import { BillingQuote } from './BillingQuote.js';
import { FormError } from '../forms/FormError.js';
import { EntitlementEditor } from './EntitlementEditor.js';
import { QuotaEditor } from './QuotaEditor.js';
import { CommerceCreate } from './CommerceCreate.js';
import { MetadataEditor } from './MetadataEditor.js';
import { NotificationPreview } from './NotificationPreview.js';
import { FindingHistory } from './FindingHistory.js';
import { TicketTransitions } from './TicketTransitions.js';
import { operationGroups, operationLabel } from './operation-navigation.js';
import { verifyReportSnapshot, type ReportScope } from './report-snapshot.js';
import { ReportDeliveryConfiguration, WorkflowVersionReview, type DeliveryConfig, type Registry } from './WorkflowReportGovernance.js';

type Request = <T>(endpoint: string, body?: unknown) => Promise<T>;
type Snapshot = {
  environment?: string;
  columns?: string[];
  items?: Record<string, unknown>[];
  next?: string;
  active?: boolean;
  revision?: number | null;
  limit?: number | null;
  policies?: { collection: string; days: number }[];
  reportSubmissionAvailable?: boolean;
  workflowSubmissionAvailable?: boolean;
  workflowRegistry?: Registry;
  reportDelivery?: DeliveryConfig;
  workflowTemplates?: { id: string; version: number; inputSchema: { type: string; additionalProperties: boolean }; available: boolean }[];
  providerChecks?:{at:number;items:{name:string;status:string}[]};
  domain?:string;
  count?:number;
  bytes?:number;
  complete?:boolean;
  startedAt?:string;
  canWrite?: boolean;
  canExport?: boolean;
  canRetry?: boolean;
  canReconcile?: boolean;
  canHold?: boolean;
  canRelease?: boolean;
  canPreviewRetention?: boolean;
  domainExports?: string[];
  domains?: string[];
  checkedAt?: string;
  capturedAt?: string;
  configured?: Record<string, boolean> | boolean;
  models?: string[];
  canGenerate?: boolean;
};

export function Operations({
  request,
  api,
  reportScope,
}: {
  reportScope?: ReportScope;
  request: Request;
  api?: ReturnType<typeof consoleApi>;
}) {
  const [section, setSection] = useState<string>('health');
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [quota, setQuota] = useState('');
  const [reason, setReason] = useState('');
  const [confirmRelease, setConfirmRelease] = useState(false);
  const [operationResult, setOperationResult] = useState<Record<string, unknown>>();
  const [collection, setCollection] = useState('');
  const [exportPages, setExportPages] = useState<
    Record<string, { next: string | null; page: number }>
  >({});
  const [storageDomain, setStorageDomain] = useState('all');
  const [reportDueAt, setReportDueAt] = useState('');
  const [reportKey, setReportKey] = useState(() => crypto.randomUUID());
  const [workflowKey,setWorkflowKey]=useState(()=>crypto.randomUUID());
  async function load(nextSection = section, cursor?: string, domain = storageDomain) {
    setBusy(true);
    setError('');
    setSnapshot(undefined);
    try {
      const query = new URLSearchParams();
      if (cursor) query.set('before', cursor);
      if (['storage-inventory','storage-usage'].includes(nextSection)) query.set('domain', domain);
      const suffix = query.toString();
      setSnapshot(
        await request<Snapshot>('/operations/' + nextSection + (suffix ? '?' + suffix : '')),
      );
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy(false);
    }
  }
  async function mutate(
    input: unknown,
    endpoint = section,
    refresh = true,
    onSuccess?: () => void,
  ) {
    setBusy(true);
    setError('');
    try {
      const result = await request<Record<string, unknown>>('/operations/' + endpoint, input);
      setOperationResult(result);
      onSuccess?.();
      setReason('');
      setQuota('');
      setConfirmRelease(false);
      if (refresh) await load();
      else setBusy(false);
    } catch (error) {
      setError(message(error));
      setBusy(false);
    }
  }
  return (
    <section className="panel">
      <h2>Application operations</h2>
      <p>
        Live target data, not onboarding drafts. Access depends on your application operator
        permissions.
      </p>
      <nav className="operation-groups" aria-label="Operations workspaces">
        {operationGroups.map((group) => (
          <section key={group.label}>
            <h3>{group.label}</h3>
            {group.ids.map((id) => (
              <button
                key={id}
                type="button"
                className="project-link"
                aria-current={section === id ? 'page' : undefined}
                disabled={busy}
                onClick={() => {
                  setSection(id);
                  setOperationResult(undefined);
                  setCollection('');
                  setReason('');
                  setQuota('');
                  setConfirmRelease(false);
                  void load(id);
                }}
              >
                {operationLabel(id)}
              </button>
            ))}
          </section>
        ))}
      </nav>
      <h3>{operationLabel(section)}</h3>
      <Button type="button" disabled={busy} onClick={() => void load()}>
        Refresh live data
      </Button>
      {busy && <p role="status">Loading application data…</p>}
      <FormError error={error} />
      {operationResult && (
        <pre role="status" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {JSON.stringify(operationResult, null, 2)}
        </pre>
      )}
      {snapshot && (
        <>
          <p>
            Target environment: <strong>{snapshot.environment ?? 'Not reported'}</strong>
          </p>
          {section === 'plugins' && (
            <p>
              Tenant activation metadata only. Plugin code is installed and invoked by the host, not
              this console.
            </p>
          )}
          {section === 'metrics' && (
            <p>
              Application-process metrics, not tenant-exclusive usage. Captured:{' '}
              {snapshot.capturedAt ?? 'Not reported'}. Refresh to take another sample.
            </p>
          )}
          {section === 'providers' && (
            <>
              <p>Last probe: {snapshot.checkedAt ?? 'Not reported'}</p>
              <p>Only configured host probes are checked; results are cached for 30 seconds.</p>
              <ul>
                {Object.entries(snapshot.configured ?? {}).map(([name, configured]) => (
                  <li key={name}>
                    {name}: {configured ? 'configured' : 'not configured'}
                  </li>
                ))}
              </ul>
              <p>A configured adapter does not establish live delivery or payment verification.</p>
            </>
          )}
          {(section === 'plans' || section === 'coupons') && snapshot.canWrite && (
            <CommerceCreate
              key={section}
              kind={section}
              busy={busy}
              submit={(input) => void mutate(input)}
            />
          )}
          {(section === 'plans' || section === 'coupons') && snapshot.canWrite && <section><h4>Record availability</h4><p>Existing subscriptions and redemptions are retained. Inactive records cannot be used for new purchases.</p>{snapshot.items?.map(row=>typeof row.id==='string'&&['active','inactive'].includes(String(row.availability))?<p key={row.id}>{String(row.name??row.id)} · {String(row.availability)} <Button disabled={busy} onClick={()=>{if(window.confirm('Change availability for future purchases?'))void mutate({action:'availability',id:row.id,expected:row.availability,availability:row.availability==='active'?'inactive':'active'})}}>{row.availability==='active'?'Deactivate':'Reactivate'}</Button></p>:null)}</section>}
          {section==='notification-templates' && <NotificationPreview request={request} rows={snapshot.items??[]} />}
          {section==='security-findings'&&<FindingHistory request={request} rows={snapshot.items??[]} />}
          {section==='integration-inventory'&&snapshot.providerChecks&&<section><h4>Host provider observations</h4><p>Checked {new Date(snapshot.providerChecks.at).toISOString()}. Metadata links are not credential configuration or proof of delivery.</p><ul>{snapshot.providerChecks.items.map(item=><li key={item.name}>{item.name}: {item.status}</li>)}</ul></section>}
          {['jobs','approvals'].includes(section) && snapshot.workflowRegistry && <WorkflowVersionReview key={snapshot.workflowRegistry.revision} registry={snapshot.workflowRegistry} draftEditor={section==='jobs'} busy={busy} submit={input=>void mutate(input,'jobs')} />}
          {section==='jobs' && <section><h4>Registered workflow execution</h4><p>Only approved versions of the host-registered starter report workflow are allowed.</p><Button disabled={busy||!snapshot.workflowSubmissionAvailable||!snapshot.workflowRegistry} onClick={()=>{const active=snapshot.workflowRegistry?.active;if(active&&window.confirm('Request this exact approved workflow version?'))void mutate({action:'execute-workflow',workflow:'starter.report',key:workflowKey,version:active.definition.version,digest:active.digest},'jobs',true,()=>setWorkflowKey(crypto.randomUUID()))}}>Request workflow execution</Button></section>}
          {section==='reports' && snapshot.reportDelivery && <ReportDeliveryConfiguration key={snapshot.reportDelivery.revision} config={snapshot.reportDelivery} busy={busy} submit={input=>void mutate(input,'reports')} />}
          {(section === 'notification-templates' || section === 'integration-inventory') &&
            snapshot.canWrite && (
              <MetadataEditor
                key={section}
                templates={section === 'notification-templates'}
                rows={snapshot.items ?? []}
                busy={busy}
                submit={(input) => void mutate(input)}
              />
            )}
          {snapshot.items && snapshot.columns ? (
            <>
              <div style={{ overflowX: 'auto' }}>
                <table>
                  <thead>
                    <tr>
                      {snapshot.columns.map((column) => (
                        <th key={column}>{column}</th>
                      ))}
                      {(section === 'jobs' ||
                        section === 'webhook-receipts' ||
                        section === 'inbox' ||
                        section === 'approvals' ||
                        section === 'retention-requests' ||
                        section === 'billing-schedules' ||
                        section === 'ai-reservations' ||
                        section === 'plugins') && <th>Actions</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {snapshot.items.map((row, index) => (
                      <tr key={String(row.id ?? index)}>
                        {snapshot.columns!.map((column) => (
                          <td key={column}>{String(row[column] ?? '—')}</td>
                        ))}
                        {(section === 'jobs' ||
                        section === 'webhook-receipts' ||
                          section === 'inbox' ||
                          section === 'approvals' ||
                          section === 'retention-requests' ||
                          section === 'billing-schedules' ||
                          section === 'ai-reservations' ||
                          section === 'plugins') && (
                          <td>
                            {section === 'webhook-receipts' && <details><summary>Delivery attempts and replay</summary>
                              <p>Delivery: {String(row.deliveryStatus ?? 'not-observed')}</p>
                              {Array.isArray(row.attempts) && <ol>{row.attempts.map((attempt, i) => <li key={i}>Attempt {String(attempt.sequence)} · {String(attempt.status)} · {typeof attempt.startedAt === 'number' ? new Date(attempt.startedAt).toLocaleString() : 'Unknown start'} · {typeof attempt.durationMs === 'number' ? String(attempt.durationMs) + ' ms' : 'Duration pending'}</li>)}</ol>}
                              {row.canRequestReplay === true && <Button type="button" disabled={busy} onClick={() => { if (window.confirm('Request replay of this verified failed event?')) void mutate({ action: 'request', id: row.id }); }}>Request webhook replay</Button>}
                              {typeof row.replay === 'object' && row.replay !== null && <p>Replay: {String((row.replay as Record<string, unknown>).status)} · digest {String((row.replay as Record<string, unknown>).digest)}</p>}
                              {row.canReviewReplay === true && typeof row.replay === 'object' && row.replay !== null && ['approve','reject'].map(action => <Button key={action} type="button" disabled={busy} onClick={() => { if (window.confirm('Decide this exact replay review?')) void mutate({ action, id: row.id, digest: (row.replay as Record<string, unknown>).digest }); }}>{action === 'approve' ? 'Approve webhook replay' : 'Reject webhook replay'}</Button>)}
                            </details>}
                            {section === 'jobs' &&
                              snapshot.canRetry &&
                              row.type === 'starter.report' &&
                              row.status === 'dead' && (
                                <Button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void mutate({ action: 'retry', id: row.id })}
                                >
                                  Retry report
                                </Button>
                              )}
                            {section === 'jobs' && Array.isArray(row.workflowTimeline) && <details><summary>Workflow run timeline</summary>{row.workflowTimeline.length === 0 ? <p>No execution attempts recorded.</p> : <ol>{row.workflowTimeline.map((attempt, i) => <li key={i}>{String(attempt.step)} · attempt {String(attempt.sequence)} · {String(attempt.status)} · {typeof attempt.startedAt === 'number' ? new Date(attempt.startedAt).toLocaleString() : 'Unknown start'} · {typeof attempt.durationMs === 'number' ? String(attempt.durationMs) + ' ms' : 'Duration pending'}</li>)}</ol>}</details>}
                            {section === 'jobs' && row.canCancelWorkflow === true && <Button type="button" disabled={busy} onClick={() => { if (window.confirm('Cancel this queued workflow?')) void mutate({ action: 'cancel-workflow', id: row.id, expectedDueAt: row.dueAt }); }}>Cancel workflow</Button>}
                            {section === 'jobs' && row.canRecoverWorkflow === true && <Button type="button" disabled={busy} onClick={() => { if (window.confirm('Recover this failed workflow?')) void mutate({ action: 'recover-workflow', id: row.id }); }}>Recover workflow</Button>}
                            {section === 'jobs' && row.canSchedule === true && (
                              <>
                                <Button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => {
                                    if (window.confirm('Cancel this queued report?'))
                                      void mutate({
                                        action: 'cancel',
                                        id: row.id,
                                        expectedDueAt: row.dueAt,
                                      });
                                  }}
                                >
                                  Cancel report
                                </Button>
                                <Button
                                  type="button"
                                  disabled={busy || !reportDueAt}
                                  onClick={() => {
                                    if (
                                      window.confirm('Reschedule this report to the selected time?')
                                    )
                                      void mutate({
                                        action: 'reschedule',
                                        id: row.id,
                                        expectedDueAt: row.dueAt,
                                        dueAt: new Date(reportDueAt).toISOString(),
                                      });
                                  }}
                                >
                                  Reschedule report
                                </Button>
                              </>
                            )}
                            {section === 'plugins' && snapshot.canWrite && (
                              <Button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  if (
                                    window.confirm(
                                      'Change tenant activation metadata for this host-registered plugin?',
                                    )
                                  )
                                    void mutate({
                                      id: row.id,
                                      revision: row.revision,
                                      enabled: !row.enabled,
                                    });
                                }}
                              >
                                {row.enabled ? 'Disable' : 'Enable'}
                              </Button>
                            )}
                            {section === 'ai-reservations' && row.canReconcile === true && (
                              <Button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  const evidenceRef = window.prompt(
                                    'Enter the reviewed incident or evidence reference. The full reservation is charged; no unknown usage is refunded.',
                                  );
                                  if (
                                    evidenceRef &&
                                    window.confirm('Conservatively settle this reservation?')
                                  )
                                    void mutate({ id: row.id, evidenceRef });
                                }}
                              >
                                Settle full reservation
                              </Button>
                            )}
                            {section === 'billing-schedules' && row.canPause === true && (
                              <Button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  if (
                                    window.confirm(
                                      'Pause future invoices? Existing invoices and in-flight charges are unaffected.',
                                    )
                                  )
                                    void mutate({
                                      action: 'pause',
                                      id: row.id,
                                      expectedDueAt: row.nextDueAt,
                                    });
                                }}
                              >
                                Pause renewals
                              </Button>
                            )}
                            {section === 'retention-requests' && row.canDecide === true && (
                              <>
                                <Button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => {
                                    if (
                                      window.confirm(
                                        'Approve and permanently delete the exact reviewed eligible snapshot?',
                                      )
                                    )
                                      void mutate({ id: row.id, decision: 'approved' });
                                  }}
                                >
                                  Approve and delete
                                </Button>
                                <Button
                                  type="button"
                                  variant="outlined"
                                  disabled={busy}
                                  onClick={() => void mutate({ id: row.id, decision: 'rejected' })}
                                >
                                  Reject
                                </Button>
                              </>
                            )}
                            {section === 'approvals' && row.canDecide === true && (
                              <>
                                <Button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => {
                                    if (
                                      window.confirm('Approve this reviewed application resource?')
                                    )
                                      void mutate({ id: row.id, decision: 'approved' });
                                  }}
                                >
                                  Approve
                                </Button>
                                <Button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => {
                                    if (
                                      window.confirm('Reject this reviewed application resource?')
                                    )
                                      void mutate({ id: row.id, decision: 'rejected' });
                                  }}
                                >
                                  Reject
                                </Button>
                              </>
                            )}
                            {section === 'inbox' && snapshot.canWrite && row.read === false && (
                              <Button
                                type="button"
                                disabled={busy}
                                onClick={() => void mutate({ action: 'read', id: row.id })}
                              >
                                Mark read
                              </Button>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {snapshot.items.length === 0 && <p>No records in this page.</p>}
              {section === 'reports' && snapshot.canExport && (
                <Button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    if (
                      !window.confirm(
                        'Export the complete bounded report snapshot for this tenant?',
                      )
                    )
                      return;
                    setBusy(true);
                    setError('');
                    try {
                      if (!reportScope) throw new Error('Report target scope is unavailable.');
                      const environment = reportScope.environment === 'default' ? snapshot.environment : reportScope.environment;
                      if (!environment) throw new Error('Report target environment is unavailable.');
                      const verified = await verifyReportSnapshot(await request('/operations/reports-export', {}), { ...reportScope, environment });
                      download('starter-report-snapshot.json', verified);
                    } catch (error) {
                      setError(message(error));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Export report snapshot
                </Button>
              )}
              {['reports', 'retention-evidence', 'audit'].includes(section) && (
                <Button
                  type="button"
                  variant="outlined"
                  disabled={busy}
                  onClick={() =>
                    download(section + '.page.json', {
                      environment: snapshot.environment,
                      columns: snapshot.columns,
                      items: snapshot.items,
                      next: snapshot.next,
                    })
                  }
                >
                  Export this projected page
                </Button>
              )}
              {snapshot.next && (
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => void load(section, snapshot.next)}
                >
                  Next page
                </Button>
              )}
            </>
          ) : (
            <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {JSON.stringify(snapshot, null, 2)}
            </pre>
          )}
          {section === 'jobs' && (
            <>
              <p>
                Only the registered starter report can be submitted here. A retry of the same
                request uses the same idempotency key.
              </p>
              <Button
                type="button"
                disabled={busy || !snapshot.reportSubmissionAvailable}
                onClick={() =>
                  void mutate({ action: 'enqueue-report', key: reportKey }, 'jobs', true, () =>
                    setReportKey(crypto.randomUUID()),
                  )
                }
              >
                Queue starter report
              </Button>
              <label>
                Schedule time (local){' '}
                <input
                  type="datetime-local"
                  value={reportDueAt}
                  onChange={(event) => setReportDueAt(event.target.value)}
                />
              </label>
              <Button
                type="button"
                disabled={busy || !snapshot.reportSubmissionAvailable || !reportDueAt}
                onClick={() =>
                  void mutate(
                    {
                      action: 'schedule-report',
                      key: reportKey,
                      dueAt: new Date(reportDueAt).toISOString(),
                    },
                    'jobs',
                    true,
                    () => setReportKey(crypto.randomUUID()),
                  )
                }
              >
                Schedule report
              </Button>
            </>
          )}
          {section === 'approvals' && (
            <p>
              Review the resource in its application before deciding. Decisions require a designated
              approver distinct from the requester.
            </p>
          )}
          {section === 'retention-evidence' && (
            <p>Recorded deletion evidence only; underlying records are not exposed.</p>
          )}
          {section === 'inbox' && snapshot.canWrite && (
            <Button type="button" disabled={busy} onClick={() => void mutate({ action: 'test' })}>
              Send test notification to myself
            </Button>
          )}
          {section === 'outbox' && snapshot.canReconcile && (
            <>
              <p>Reconcile one page of recorded job state without redispatching deliveries.</p>
              <Button
                type="button"
                disabled={busy}
                onClick={() =>
                  void mutate(
                    {
                      action: 'reconcile',
                      ...(typeof operationResult?.next === 'string'
                        ? { after: operationResult.next }
                        : {}),
                    },
                    'outbox',
                    false,
                  )
                }
              >
                Reconcile outbox page
              </Button>
            </>
          )}
          {section==='storage-usage' && <section><h4>Observed authorized storage</h4><p>{snapshot.count??'—'} objects · {snapshot.bytes??'—'} bytes · {snapshot.complete?'Completed bounded traversal':'Partial observation (lower bound)'}</p><p>Started {snapshot.startedAt??'—'} · checked {snapshot.checkedAt??'—'}. Not a billing-grade total or a consistent point-in-time snapshot.</p></section>}
          {(section === 'storage-inventory'||section==='storage-usage') && (
            <label className="field">
              Storage domain
              <select
                value={storageDomain}
                disabled={busy}
                onChange={(event) => {
                  const next = event.target.value;
                  setStorageDomain(next);
                  void load(section, undefined, next);
                }}
              >
                {(snapshot.domains??['all','documents','reports','attachments','exports']).map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {section === 'governance' && Boolean(snapshot.domainExports?.length) && (
            <section>
              <h4>Authorized domain metadata exports</h4>
              <p>Download separate domain batches of up to 100 metadata records.</p>
              {snapshot.domainExports?.map((name) => (
                <Button
                  key={name}
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    if (!window.confirm('Export approved metadata for ' + name + '?')) return;
                    setBusy(true);
                    setError('');
                    try {
                      const state = exportPages[name];
                      const page = state?.next ? state.page + 1 : 1;
                      const result = await request<{ next: string | null }>(
                        '/operations/domain-export',
                        { collection: name, ...(state?.next && { cursor: state.next }) },
                      );
                      download(name + '.metadata.' + page + '.json', result);
                      setExportPages((previous) => ({
                        ...previous,
                        [name]: { page, next: result.next },
                      }));
                    } catch (error) {
                      setError(message(error));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  {exportPages[name]?.next ? 'Next batch of ' : 'Start export of '}
                  {name}
                </Button>
              ))}
            </section>
          )}
          {section === 'governance' &&
            snapshot.canPreviewRetention &&
            !snapshot.active &&
            Boolean(snapshot.policies?.length) && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void mutate(
                    {
                      collection,
                      ...(typeof operationResult?.next === 'string'
                        ? { after: operationResult.next }
                        : {}),
                    },
                    'retention',
                    false,
                  );
                }}
              >
                <label className="field">
                  Retention collection
                  <select
                    required
                    value={collection}
                    onChange={(event) => {
                      setCollection(event.target.value);
                      setOperationResult(undefined);
                    }}
                  >
                    <option value="">Choose a policy</option>
                    {snapshot.policies?.map((policy) => (
                      <option key={policy.collection} value={policy.collection}>
                        {policy.collection} ({policy.days} days)
                      </option>
                    ))}
                  </select>
                </label>
                <Button type="submit" disabled={busy || !collection}>
                  Preview eligible records
                </Button>
                <p>No records are deleted by this preview.</p>
                <Button
                  type="button"
                  variant="outlined"
                  disabled={busy || !collection}
                  onClick={() => {
                    if (
                      window.confirm(
                        'Submit the first eligible page as an exact snapshot for independent review?',
                      )
                    )
                      void mutate({ action: 'request', collection }, 'retention-requests', false);
                  }}
                >
                  Request retention approval for first page
                </Button>
              </form>
            )}
          {section === 'notifications' && (
            <p>
              Only recorded, verified provider receipts are shown. An empty page does not mean no
              notifications were sent.
            </p>
          )}
          {section === 'ai' && snapshot.canGenerate && (
            <>
              <LiveAI request={request} models={snapshot.models ?? []} />
              {api && (
                <GroundedDeveloperAssistant
                  api={api}
                  request={request}
                  models={snapshot.models ?? []}
                />
              )}
            </>
          )}
          {section === 'plans' && <BillingQuote request={request} />}
          {section === 'quotas' && snapshot.canWrite && (
            <QuotaEditor request={request} onSaved={() => void load()} />
          )}
          {(section === 'support-tickets' || section === 'security-findings') &&
            snapshot.canWrite && (
              <TicketTransitions
                findings={section === 'security-findings'}
                rows={snapshot.items ?? []}
                busy={busy}
                save={(input) => void mutate(input)}
              />
            )}
          {section === 'entitlements' && snapshot.canWrite && (
            <EntitlementEditor request={request} onSaved={() => void load()} />
          )}
          {section === 'billing' && snapshot.canWrite && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (/^\d+$/.test(quota)) void mutate({ limit: Number(quota) });
              }}
            >
              <label className="field">
                New monthly quota
                <input
                  required
                  type="number"
                  min="0"
                  step="1"
                  value={quota}
                  onChange={(event) => setQuota(event.target.value)}
                />
              </label>
              <Button type="submit" disabled={busy}>
                Update quota
              </Button>
            </form>
          )}
          {section === 'governance' &&
            (snapshot.active
              ? snapshot.canRelease && (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (confirmRelease && snapshot.revision)
                        void mutate({ action: 'release', revision: snapshot.revision });
                    }}
                  >
                    <label>
                      <input
                        type="checkbox"
                        checked={confirmRelease}
                        onChange={(event) => setConfirmRelease(event.target.checked)}
                      />{' '}
                      Request release of the current legal hold
                    </label>
                    <p>Release requires a distinct authorized reviewer and the current revision.</p>
                    <Button type="submit" disabled={busy || !confirmRelease}>
                      Release hold
                    </Button>
                  </form>
                )
              : snapshot.canHold && (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      void mutate({ action: 'hold', reason });
                    }}
                  >
                    <label className="field">
                      Legal hold reason
                      <input
                        required
                        maxLength={500}
                        value={reason}
                        onChange={(event) => setReason(event.target.value)}
                      />
                    </label>
                    <Button type="submit" disabled={busy}>
                      Place legal hold
                    </Button>
                  </form>
                ))}
        </>
      )}
    </section>
  );
}
