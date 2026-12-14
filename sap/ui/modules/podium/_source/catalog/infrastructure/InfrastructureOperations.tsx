import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { consoleApi } from '../../api.js';

const actions = [
  'secret-evidence',
  'secret-policy',
  'rotate-secret',
  'logs',
  'trace',
  'metrics',
  'slo',
  'configure-slo',
  'incidents',
  'cost',
] as const;
type Action = (typeof actions)[number];
export function InfrastructureOperations({
  api,
  path,
  canOperate,
}: {
  api: ReturnType<typeof consoleApi>;
  path: string;
  canOperate: boolean;
}) {
  const [action, setAction] = useState<Action>('secret-evidence');
  const [reference, setReference] = useState('');
  const [revision, setRevision] = useState('1');
  const [correlationId, setCorrelationId] = useState('');
  const [metric, setMetric] = useState('availability');
  const [threshold, setThreshold] = useState('99.9');
  const [windowMinutes, setWindowMinutes] = useState('60');
  const [level, setLevel] = useState('all');
  const [offset, setOffset] = useState(0);
  const [queryWindow, setQueryWindow] = useState<{ from: string; to: string }>();
  const [result, setResult] = useState<unknown>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const write = action === 'rotate-secret' || action === 'configure-slo';
  function clear() {
    setResult(undefined);
    setError('');
    setOffset(0);
    setQueryWindow(undefined);
  }
  async function run(next = 0) {
    setBusy(true);
    setError('');
    setResult(undefined);
    const now = Date.now();
    const window =
      next > 0 && queryWindow
        ? queryWindow
        : { from: new Date(now - 3600000).toISOString(), to: new Date(now).toISOString() };
    setQueryWindow(window);
    const params: Record<string, string | number> = action.startsWith('secret-')
      ? { reference }
      : action === 'rotate-secret'
        ? { reference, revision: Number(revision) }
        : action === 'trace'
          ? { correlationId }
          : action === 'logs'
            ? { ...window, level, offset: next, limit: 25 }
            : action === 'incidents'
              ? window
              : action === 'metrics'
                ? { ...window, metric }
                : action === 'configure-slo'
                  ? {
                      metric,
                      threshold: Number(threshold),
                      source: 'prometheus',
                      windowMinutes: Number(windowMinutes),
                      revision: Number(revision),
                    }
                  : {};
    try {
      if (write && !windowConfirm()) return;
      const query = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
      const response = await api<unknown>(
        path + '/' + action + (write ? '' : '?' + query),
        write ? 'POST' : 'GET',
        write ? params : undefined,
      );
      setResult(response);
      setOffset(next);
    } catch {
      setError(
        'Operation denied, stale, invalid or provider unavailable. No secret values are displayed.',
      );
    } finally {
      setBusy(false);
    }
  }
  function windowConfirm() {
    return globalThis.confirm('Submit this explicitly reviewed provider action?');
  }
  const next =
    result && typeof result === 'object' && 'next' in result && typeof result.next === 'number'
      ? result.next
      : null;
  return (
    <section aria-label="Infrastructure operations evidence">
      <h3>Secret rotation and observability</h3>
      <p>
        Host-bound metadata only. Logs display fixed event codes, not arbitrary messages. Queries
        cover the last hour.
      </p>
      <fieldset disabled={busy}>
        <label>
          Operations action{' '}
          <select
            value={action}
            onChange={(e) => {
              setAction(e.target.value as Action);
              clear();
            }}
          >
            {actions
              .filter((a) => canOperate || !['rotate-secret', 'configure-slo'].includes(a))
              .map((a) => (
                <option key={a}>{a}</option>
              ))}
          </select>
        </label>
        {(action.startsWith('secret-') || action === 'rotate-secret') && (
          <label>
            Secret reference{' '}
            <input
              value={reference}
              onChange={(e) => {
                setReference(e.target.value);
                clear();
              }}
            />
          </label>
        )}
        {write && (
          <label>
            Expected revision{' '}
            <input
              type="number"
              min="0"
              value={revision}
              onChange={(e) => {
                setRevision(e.target.value);
                clear();
              }}
            />
          </label>
        )}
        {action === 'trace' && (
          <label>
            Correlation ID{' '}
            <input
              value={correlationId}
              onChange={(e) => {
                setCorrelationId(e.target.value);
                clear();
              }}
            />
          </label>
        )}
        {(action === 'metrics' || action === 'configure-slo') && (
          <label>
            Metric{' '}
            <select
              value={metric}
              onChange={(e) => {
                setMetric(e.target.value);
                clear();
              }}
            >
              <option>availability</option>
              <option>error-rate</option>
              <option>latency-p95</option>
            </select>
          </label>
        )}
        {action === 'configure-slo' && (
          <>
            <label>
              SLO threshold{' '}
              <input
                type="number"
                min="0"
                step="any"
                value={threshold}
                onChange={(e) => {
                  setThreshold(e.target.value);
                  clear();
                }}
              />
            </label>
            <label>
              Measurement window (minutes){' '}
              <input
                type="number"
                min="1"
                max="1440"
                value={windowMinutes}
                onChange={(e) => {
                  setWindowMinutes(e.target.value);
                  clear();
                }}
              />
            </label>
          </>
        )}
        {action === 'logs' && (
          <label>
            Log level{' '}
            <select
              value={level}
              onChange={(e) => {
                setLevel(e.target.value);
                clear();
              }}
            >
              {['all', 'info', 'warn', 'error'].map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </label>
        )}
        <Button type="button" onClick={() => void run()}>
          Run operations action
        </Button>
        {next !== null && (
          <Button type="button" onClick={() => void run(next)}>
            Next log page
          </Button>
        )}
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {result !== undefined && (
        <>
          <p role="status">Metadata received{action === 'logs' ? ' · offset ' + offset : ''}</p>
          <pre>{JSON.stringify(result, null, 2)}</pre>
        </>
      )}
    </section>
  );
}
