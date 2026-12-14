import { EmptyFeature } from '../../components/FeatureOverview.js';
import { GovernedStorageActions, type StorageActions } from '../storage/GovernedStorageActions.js';
import { StorageUploadRequest } from '../storage/StorageUploadRequest.js';
import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { download, message } from '../../api.js';
import { GroundedDeveloperAssistant } from '../ai/GroundedDeveloperAssistant.js';
import type { consoleApi } from '../../api.js';
import { LiveAI } from '../ai/LiveAI.js';
import { AIGovernance } from '../ai/AIGovernance.js';
import { BillingQuote } from '../commerce/BillingQuote.js';
import { InvoiceDetail } from '../commerce/InvoiceDetail.js';
import { SubscriptionQuote } from '../commerce/SubscriptionQuote.js';
import { BillingLifecycle } from '../commerce/BillingLifecycle.js';
import { RefundReview } from '../commerce/RefundReview.js';
import { PlanEntitlementMapping } from '../commerce/PlanEntitlementMapping.js';
import { FormError } from '../../forms/FormError.js';
import { EntitlementEditor } from '../commerce/EntitlementEditor.js';
import { QuotaEditor } from '../storage/QuotaEditor.js';
import { CommerceCreate } from '../commerce/CommerceCreate.js';
import { PlanLifecycle } from '../commerce/PlanLifecycle.js';
import { MetadataEditor } from '../storage/MetadataEditor.js';
import { NotificationManagement } from '../notifications/NotificationManagement.js';
import { NotificationPreview } from '../notifications/NotificationPreview.js';
import { FindingHistory } from './FindingHistory.js';
import { TicketTransitions } from '../support/TicketTransitions.js';
import { TicketAssignment } from '../support/TicketAssignment.js';
import { SupportTicketDetails } from '../support/SupportTicketDetails.js';
import { RealtimeDiagnostics } from './RealtimeDiagnostics.js';
import { operationGroups, operationLabel } from '../operation-navigation.js';
import { verifyReportSnapshot, type ReportScope } from '../report-snapshot.js';
import {
  ReportDeliveryConfiguration,
  WorkflowVersionReview,
  type DeliveryConfig,
  type Registry,
} from './WorkflowReportGovernance.js';

type Request = <T>(endpoint: string, body?: unknown) => Promise<T>;
type Snapshot = {
  diagnostics?: Parameters<typeof RealtimeDiagnostics>[0]['diagnostics'];
  collaboration?: Parameters<typeof RealtimeDiagnostics>[0]['collaboration'];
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
  workflowTemplates?: {
    id: string;
    version: number;
    inputSchema: { type: string; additionalProperties: boolean };
    available: boolean;
  }[];
  providerChecks?: { at: number; items: { name: string; status: string }[] };
  domain?: string;
  count?: number;
  bytes?: number;
  complete?: boolean;
  startedAt?: string;
  canWrite?: boolean;
  canRequestStorageUpload?: boolean;
  governedStorage?: StorageActions;
  canExport?: boolean;
  canRetry?: boolean;
  canApproveChannels?: boolean;
  canReconcile?: boolean;
  canHold?: boolean;
  canRelease?: boolean;
  canPreviewRetention?: boolean;
  domainExports?: string[];
  domains?: string[];
  aggregates?: {
    domain: string;
    count: number;
    bytes: number;
    complete: boolean;
    startedAt: string;
    checkedAt: string;
  }[];
  checkedAt?: string;
  capturedAt?: string;
  configured?: Record<string, boolean> | boolean;
  models?: string[];
  canGenerate?: boolean;
  canReviseBudget?: boolean;
  hostLimit?: number;
  catalog?: {
    model: string;
    provider: string;
    availability: string;
    fallbackConfigured: boolean;
  }[];
  usage?: {
    inputTokens: number;
    outputTokens: number;
    completed: number;
    averageLatencyMs: number | null;
    estimatedCost: { currency: string; micros: number } | null;
  };
  guardrails?: Record<string, unknown>;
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
  const [operationQuery, setOperationQuery] = useState('');
  const visibleGroups = operationGroups
    .map((group) => ({
      ...group,
      ids: group.ids.filter((id) =>
        (group.label + ' ' + operationLabel(id) + ' ' + id)
          .toLowerCase()
          .includes(operationQuery.trim().toLowerCase()),
      ),
    }))
    .filter((group) => group.ids.length);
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
  const [resumeCursor, setResumeCursor] = useState<Record<string, string>>({});
  const [exportStarts, setExportStarts] = useState<Record<string, string>>({});
  const [reportDueAt, setReportDueAt] = useState('');
  const [reportKey, setReportKey] = useState(() => crypto.randomUUID());
  const [workflowKey, setWorkflowKey] = useState(() => crypto.randomUUID());
  async function load(nextSection = section, cursor?: string, domain = storageDomain) {
    setBusy(true);
    setError('');
    setSnapshot(undefined);
    try {
      const query = new URLSearchParams();
      if (cursor) query.set('before', cursor);
      if (['storage-inventory', 'storage-usage'].includes(nextSection)) query.set('domain', domain);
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
      <label className="field">
        Search operations
        <input
          type="search"
          value={operationQuery}
          onChange={(event) => setOperationQuery(event.target.value)}
        />
      </label>
      {!visibleGroups.length && (
        <EmptyFeature title="No matching operations">
          Try health, billing, storage or notifications.
        </EmptyFeature>
      )}
      <nav className="operation-groups feature-operation-groups" aria-label="Operations workspaces">
        {visibleGroups.map((group) => (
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
      <div className="section-head">
        <h3>{operationLabel(section)}</h3>
        <Button type="button" disabled={busy} onClick={() => void load()}>
          Refresh live data
        </Button>
      </div>
      {!snapshot && !busy && !error && (
        <EmptyFeature title="No live data loaded">
          Select an operation or refresh live data to inspect the authorized target.
        </EmptyFeature>
      )}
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
          {section === 'realtime' && (
            <RealtimeDiagnostics
              diagnostics={snapshot.diagnostics}
              collaboration={snapshot.collaboration}
            />
          )}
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
          {(section === 'plans' || section === 'coupons') && snapshot.canWrite && (
            <section>
              <h4>Record availability</h4>
              <p>
                Existing subscriptions and redemptions are retained. Inactive records cannot be used
                for new purchases.
              </p>
              {snapshot.items?.map((row) =>
                typeof row.id === 'string' &&
                ['active', 'inactive'].includes(String(row.availability)) &&
                !row.supersededBy ? (
                  <p key={row.id}>
                    {String(row.name ?? row.id)} · {String(row.availability)}{' '}
                    <Button
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm('Change availability for future purchases?'))
                          void mutate({
                            action: 'availability',
                            id: row.id,
                            expected: row.availability,
                            availability: row.availability === 'active' ? 'inactive' : 'active',
                          });
                      }}
                    >
                      {row.availability === 'active' ? 'Deactivate' : 'Reactivate'}
                    </Button>
                  </p>
                ) : null,
              )}
            </section>
          )}
          {section === 'plans' && snapshot.canWrite && (
            <PlanLifecycle
              rows={snapshot.items ?? []}
              busy={busy}
              request={request}
              onSaved={() => void load()}
            />
          )}
          {section === 'notification-templates' && (
            <NotificationManagement
              key="notification-management"
              request={request}
              mode="templates"
              canWrite={snapshot.canWrite === true}
              canApprove={snapshot.canApproveChannels === true}
            />
          )}
          {section === 'integration-inventory' && (
            <NotificationManagement
              key="webhook-management"
              request={request}
              mode="webhooks"
              canWrite={snapshot.canWrite === true}
            />
          )}
          {section === 'notification-deliveries' && (
            <NotificationManagement
              key="delivery-management"
              request={request}
              mode="delivery"
              canWrite={snapshot.canRetry === true}
            />
          )}
          {section === 'notification-templates' && (
            <NotificationPreview request={request} rows={snapshot.items ?? []} />
          )}
          {section === 'security-findings' && (
            <FindingHistory request={request} rows={snapshot.items ?? []} />
          )}
          {section === 'integration-inventory' && snapshot.providerChecks && (
            <section>
              <h4>Host provider observations</h4>
              <p>
                Checked {new Date(snapshot.providerChecks.at).toISOString()}. Metadata links are not
                credential configuration or proof of delivery.
              </p>
              <ul>
                {snapshot.providerChecks.items.map((item) => (
                  <li key={item.name}>
                    {item.name}: {item.status}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {['jobs', 'approvals'].includes(section) && snapshot.workflowRegistry && (
            <WorkflowVersionReview
              key={snapshot.workflowRegistry.revision}
              registry={snapshot.workflowRegistry}
              draftEditor={section === 'jobs'}
              busy={busy}
              submit={(input) => void mutate(input, 'jobs')}
            />
          )}
          {section === 'jobs' && (
            <section>
              <h4>Registered workflow execution</h4>
              <p>
                Only approved versions of the host-registered starter report workflow are allowed.
              </p>
              <Button
                disabled={
                  busy || !snapshot.workflowSubmissionAvailable || !snapshot.workflowRegistry
                }
                onClick={() => {
                  const active = snapshot.workflowRegistry?.active;
                  if (active && window.confirm('Request this exact approved workflow version?'))
                    void mutate(
                      {
                        action: 'execute-workflow',
                        workflow: 'starter.report',
                        key: workflowKey,
                        version: active.definition.version,
                        digest: active.digest,
                      },
                      'jobs',
                      true,
                      () => setWorkflowKey(crypto.randomUUID()),
                    );
                }}
              >
                Request workflow execution
              </Button>
            </section>
          )}
          {section === 'reports' && snapshot.reportDelivery && (
            <ReportDeliveryConfiguration
              key={snapshot.reportDelivery.revision}
              config={snapshot.reportDelivery}
              busy={busy}
              submit={(input) => void mutate(input, 'reports')}
            />
          )}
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
                            {section === 'webhook-receipts' && (
                              <details>
                                <summary>Delivery attempts and replay</summary>
                                <p>Delivery: {String(row.deliveryStatus ?? 'not-observed')}</p>
                                {Array.isArray(row.attempts) && (
                                  <ol>
                                    {row.attempts.map((attempt, i) => (
                                      <li key={i}>
                                        Attempt {String(attempt.sequence)} ·{' '}
                                        {String(attempt.status)} ·{' '}
                                        {typeof attempt.startedAt === 'number'
                                          ? new Date(attempt.startedAt).toLocaleString()
                                          : 'Unknown start'}{' '}
                                        ·{' '}
                                        {typeof attempt.durationMs === 'number'
                                          ? String(attempt.durationMs) + ' ms'
                                          : 'Duration pending'}
                                      </li>
                                    ))}
                                  </ol>
                                )}
                                {row.canRequestReplay === true && (
                                  <Button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => {
                                      if (
                                        window.confirm(
                                          'Request replay of this verified failed event?',
                                        )
                                      )
                                        void mutate({ action: 'request', id: row.id });
                                    }}
                                  >
                                    Request webhook replay
                                  </Button>
                                )}
                                {typeof row.replay === 'object' && row.replay !== null && (
                                  <p>
                                    Replay: {String((row.replay as Record<string, unknown>).status)}{' '}
                                    · digest{' '}
                                    {String((row.replay as Record<string, unknown>).digest)}
                                  </p>
                                )}
                                {row.canReviewReplay === true &&
                                  typeof row.replay === 'object' &&
                                  row.replay !== null &&
                                  ['approve', 'reject'].map((action) => (
                                    <Button
                                      key={action}
                                      type="button"
                                      disabled={busy}
                                      onClick={() => {
                                        if (window.confirm('Decide this exact replay review?'))
                                          void mutate({
                                            action,
                                            id: row.id,
                                            digest: (row.replay as Record<string, unknown>).digest,
                                          });
                                      }}
                                    >
                                      {action === 'approve'
                                        ? 'Approve webhook replay'
                                        : 'Reject webhook replay'}
                                    </Button>
                                  ))}
                              </details>
                            )}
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
                            {section === 'jobs' && Array.isArray(row.workflowTimeline) && (
                              <details>
                                <summary>Workflow run timeline</summary>
                                {row.workflowTimeline.length === 0 ? (
                                  <p>No execution attempts recorded.</p>
                                ) : (
                                  <ol>
                                    {row.workflowTimeline.map((attempt, i) => (
                                      <li key={i}>
                                        {String(attempt.step)} · attempt {String(attempt.sequence)}{' '}
                                        · {String(attempt.status)} ·{' '}
                                        {typeof attempt.startedAt === 'number'
                                          ? new Date(attempt.startedAt).toLocaleString()
                                          : 'Unknown start'}{' '}
                                        ·{' '}
                                        {typeof attempt.durationMs === 'number'
                                          ? String(attempt.durationMs) + ' ms'
                                          : 'Duration pending'}
                                      </li>
                                    ))}
                                  </ol>
                                )}
                              </details>
                            )}
                            {section === 'jobs' && row.canCancelWorkflow === true && (
                              <Button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  if (window.confirm('Cancel this queued workflow?'))
                                    void mutate({
                                      action: 'cancel-workflow',
                                      id: row.id,
                                      expectedDueAt: row.dueAt,
                                    });
                                }}
                              >
                                Cancel workflow
                              </Button>
                            )}
                            {section === 'jobs' && row.canRecoverWorkflow === true && (
                              <Button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  if (window.confirm('Recover this failed workflow?'))
                                    void mutate({ action: 'recover-workflow', id: row.id });
                                }}
                              >
                                Recover workflow
                              </Button>
                            )}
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
                      const environment =
                        reportScope.environment === 'default'
                          ? snapshot.environment
                          : reportScope.environment;
                      if (!environment)
                        throw new Error('Report target environment is unavailable.');
                      const verified = await verifyReportSnapshot(
                        await request('/operations/reports-export', {}),
                        { ...reportScope, environment },
                      );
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
          {section === 'storage-usage' && (
            <section>
              <h4>Observed authorized storage</h4>
              <p>
                {snapshot.count ?? '—'} objects · {snapshot.bytes ?? '—'} bytes ·{' '}
                {snapshot.complete
                  ? 'Completed bounded traversal'
                  : 'Partial observation (lower bound)'}
              </p>
              <p>
                Started {snapshot.startedAt ?? '—'} · checked {snapshot.checkedAt ?? '—'}. Not a
                billing-grade total or a consistent point-in-time snapshot.
              </p>
            </section>
          )}
          {section === 'storage-usage' && Boolean(snapshot.aggregates?.length) && (
            <section>
              <h4>Domain observations</h4>
              <table>
                <thead>
                  <tr>
                    <th>Domain</th>
                    <th>Objects</th>
                    <th>Bytes</th>
                    <th>Coverage</th>
                    <th>Checked at</th>
                  </tr>
                </thead>
                <tbody>
                  {snapshot.aggregates?.map((row) => (
                    <tr key={row.domain}>
                      <td>{row.domain}</td>
                      <td>{row.count}</td>
                      <td>{row.bytes}</td>
                      <td>{row.complete ? 'Complete traversal' : 'Partial (lower bound)'}</td>
                      <td>{row.checkedAt}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p>
                Each row is independently observed. Totals may change while the provider is being
                traversed.
              </p>
            </section>
          )}
          {section === 'storage-inventory' && snapshot.canRequestStorageUpload && (
            <StorageUploadRequest request={request} />
          )}
          {section === 'storage-inventory' &&
            snapshot.governedStorage &&
            Object.values(snapshot.governedStorage).some(Boolean) && (
              <GovernedStorageActions request={request} capabilities={snapshot.governedStorage} />
            )}
          {(section === 'storage-inventory' || section === 'storage-usage') && (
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
                {(
                  snapshot.domains ?? ['all', 'documents', 'reports', 'attachments', 'exports']
                ).map((name) => (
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
              <p>
                Download bounded metadata batches. To resume after a refresh, paste the next
                checkpoint from the last downloaded page for the same domain. Checkpoints expire
                after 24 hours.
              </p>
              {snapshot.domainExports?.map((name) => (
                <div key={name}>
                  <label className="field">
                    {name} checkpoint (optional)
                    <input
                      value={resumeCursor[name] ?? ''}
                      maxLength={36}
                      disabled={busy}
                      onChange={(event) =>
                        setResumeCursor((previous) => ({
                          ...previous,
                          [name]: event.target.value.trim(),
                        }))
                      }
                    />
                  </label>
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
                        const cursor = resumeCursor[name] || state?.next;
                        const startId = cursor
                          ? undefined
                          : exportStarts[name] || crypto.randomUUID();
                        if (startId)
                          setExportStarts((previous) => ({ ...previous, [name]: startId }));
                        const result = await request<{
                          next: string | null;
                          manifest: { exportId: string; sequence: number };
                        }>('/operations/domain-export', {
                          collection: name,
                          ...(cursor ? { cursor } : { startId }),
                        });
                        const page = result.manifest.sequence;
                        download(
                          name + '.metadata.' + result.manifest.exportId + '.' + page + '.json',
                          result,
                        );
                        setResumeCursor((previous) => ({ ...previous, [name]: '' }));
                        if (!result.next)
                          setExportStarts((previous) => ({ ...previous, [name]: '' }));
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
                    {resumeCursor[name] || exportPages[name]?.next
                      ? 'Continue export of '
                      : 'Start export of '}
                    {name}
                  </Button>
                </div>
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
                  disabled={
                    busy ||
                    operationResult?.collection !== collection ||
                    typeof operationResult?.snapshotHash !== 'string' ||
                    !operationResult?.eligible
                  }
                  onClick={() => {
                    if (
                      operationResult?.collection === collection &&
                      typeof operationResult.snapshotHash === 'string' &&
                      window.confirm('Submit the exact previewed records for independent review?')
                    )
                      void mutate(
                        {
                          action: 'request',
                          collection,
                          snapshotHash: operationResult.snapshotHash,
                          ...(typeof operationResult.after === 'string' && {
                            after: operationResult.after,
                          }),
                        },
                        'retention-requests',
                        false,
                      );
                  }}
                >
                  Request approval for previewed page
                </Button>
              </form>
            )}
          {section === 'notifications' && (
            <p>
              Only recorded, verified provider receipts are shown. An empty page does not mean no
              notifications were sent.
            </p>
          )}
          {section === 'ai' && snapshot.catalog && (
            <AIGovernance snapshot={snapshot} busy={busy} submit={(input) => void mutate(input)} />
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
          {section === 'plans' && snapshot.canWrite && <PlanEntitlementMapping request={request} />}
          {section === 'invoices' && <InvoiceDetail request={request} />}
          {section === 'refunds' && <RefundReview request={request} />}
          {section === 'subscriptions' && (
            <>
              <SubscriptionQuote request={request} />
              <BillingLifecycle
                request={request}
                rows={snapshot.items ?? []}
                onSaved={() => void load()}
              />
            </>
          )}
          {['usage', 'usage-summary', 'billing'].includes(section) && (
            <BillingLifecycle request={request} trends />
          )}
          {section === 'quotas' && snapshot.canWrite && (
            <QuotaEditor request={request} onSaved={() => void load()} />
          )}
          {section === 'support-tickets' && snapshot.canWrite && (
            <TicketAssignment
              rows={snapshot.items ?? []}
              busy={busy}
              save={(input) => void mutate(input)}
            />
          )}
          {section === 'support-tickets' && (
            <SupportTicketDetails rows={snapshot.items ?? []} request={request} />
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
