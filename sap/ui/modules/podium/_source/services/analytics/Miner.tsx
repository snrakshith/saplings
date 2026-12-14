import { FeatureOverview, LoadingFeature } from '../../components/FeatureOverview.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message } from '../../api.js';
import { useForm } from '../../forms/useForm.js';
import { downloadAnalytics } from '../download-analytics.js';
import { GrowthManagement } from './GrowthManagement.js';
import { MinerExperiments } from './MinerExperiments.js';
import { ProductAnalytics } from './ProductAnalytics.js';
import { MinerResults, type Result } from './MinerResults.js';
import { MinerTargeting } from './MinerTargeting.js';
import { AdvancedTrendFields } from './AdvancedTrendFields.js';
import { AnalyticsBoards } from './AnalyticsBoards.js';
import { AnalyticsRules } from './AnalyticsRules.js';
import { SubjectExplorer } from './SubjectExplorer.js';
import { downloadInsightCsv } from '../download-analytics.js';
import { text, type Inventory } from '../miner-model.js';
import type { Request } from '../configuration/RemoteConfig.js';

const day = 86_400_000;
const readDate = (time: number) => new Date(time).toISOString().slice(0, 10);

export function Miner({ request }: { request: Request }) {
  const [inventory, setInventory] = useState<Inventory>();
  const [view, setView] = useState('insights');
  const [compare, setCompare] = useState(false);
  const [chartStyle, setChartStyle] = useState<'line' | 'bar' | 'table'>('line');
  const [previousResult, setPreviousResult] = useState<Result>();
  const [result, setResult] = useState<Result>();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [from, setFrom] = useState(() => readDate(Date.now() - 6 * day));
  const [through, setThrough] = useState(() => readDate(Date.now()));
  const [cohort, setCohort] = useState('');
  const [type, setType] = useState('trend');
  const [reportSearch, setReportSearch] = useState('');
  const [eventSearch, setEventSearch] = useState('');
  const [editing, setEditing] = useState<Record<string, unknown>>();
  const [editorRevision, setEditorRevision] = useState(0);
  const [resultWindow, setResultWindow] = useState<{
    from: string;
    through: string;
    cohort: string;
  }>();
  const [segments, setSegments] = useState<string[]>([]);
  const [experimentId, setExperimentId] = useState<string>();
  const reportForm = useForm();
  const activeReport = useRef<AbortController | null>(null);
  const [reportRunning, setReportRunning] = useState(false);
  useEffect(() => () => activeReport.current?.abort(), [request]);
  const load = useCallback(async () => setInventory(await request<Inventory>('/miner')), [request]);
  useEffect(() => {
    void load().catch((error) => setError(message(error)));
  }, [load]);

  async function apply(input: Record<string, unknown>, refresh = false) {
    setError('');
    setNotice('');
    const expensive = ['report', 'compare-funnel', 'results', 'experiment-export'].includes(
      String(input.action),
    );
    if (expensive && activeReport.current) return;
    const controller = expensive ? new AbortController() : undefined;
    if (controller) {
      activeReport.current = controller;
      setReportRunning(true);
    }
    try {
      if (
        expensive &&
        (!Number.isFinite(Date.parse(from)) ||
          !Number.isFinite(Date.parse(through)) ||
          Date.parse(through) < Date.parse(from) ||
          Date.parse(through) - Date.parse(from) >= 90 * day)
      )
        throw Error('Choose a valid reporting window of up to 90 UTC days.');
      const data = await request(
        '/miner',
        {
          from: Date.parse(from),
          to: Date.parse(through) + day,
          cohort: cohort || undefined,
          ...input,
        },
        controller?.signal,
      );
      if (controller?.signal.aborted) return;
      if (['report', 'compare-funnel', 'results'].includes(String(input.action)))
        setResultWindow({
          from,
          through,
          cohort:
            input.action === 'compare-funnel'
              ? 'All subjects and selected cohorts'
              : cohort || 'All subjects',
        });
      if (input.action === 'report') {
        setPreviousResult(undefined);
        if (compare) {
          const start = Date.parse(from),
            end = Date.parse(through) + day;
          try {
            const previous = await request(
              '/miner',
              { ...input, from: start - (end - start), to: start, cohort: cohort || undefined },
              controller?.signal,
            );
            if (controller?.signal.aborted) return;
            setPreviousResult({
              kind:
                (input.report as { type: string }).type === 'trend'
                  ? 'trends'
                  : (input.report as { type: string }).type,
              data: previous,
            } as Result);
          } catch (cause) {
            if (controller?.signal.aborted) return;
            setNotice('Current report loaded; preceding period unavailable: ' + message(cause));
          }
        }
      } else if (expensive && input.action !== 'experiment-export') setPreviousResult(undefined);
      if (input.action === 'compare-funnel') {
        setExperimentId(undefined);
        setResult({ kind: 'comparison', data } as Result);
      } else if (input.action === 'experiment-export') {
        downloadAnalytics('experiment-results.json', data);
      } else if (input.action === 'report') {
        setExperimentId(undefined);
        const type = (input.report as { type: string }).type;
        setResult({ kind: type === 'trend' ? 'trends' : type, data } as Result);
      } else if (input.action === 'results') {
        setView('insights');
        setExperimentId(String(input.id));
        setResult({ kind: 'experiment', data } as Result);
      } else {
        setNotice('Changes saved.');
      }
      if (refresh) await load();
    } catch (cause) {
      if (controller?.signal.aborted) {
        setNotice('Report cancelled.');
        return;
      }
      throw cause;
    } finally {
      if (controller && activeReport.current === controller) {
        activeReport.current = null;
        setReportRunning(false);
      }
    }
  }
  function run(input: Record<string, unknown>, refresh = false) {
    void apply(input, refresh).catch((error) => setError(message(error)));
  }

  function preset(days: number) {
    setFrom(readDate(Date.now() - (days - 1) * day));
    setThrough(readDate(Date.now()));
  }
  function editReport(report?: Record<string, unknown>) {
    setView('insights');
    setEditing(report);
    setType(String(report?.type ?? 'trend'));
    setSegments([]);
    setEditorRevision((current) => current + 1);
    if (report) document.getElementById('miner-builder')?.scrollIntoView({ block: 'start' });
  }
  const reportKinds = [
    ['trend', 'Trends', 'Measure event volume and unique subjects.'],
    ['funnel', 'Funnels', 'Measure conversion through ordered steps.'],
    ['retention', 'Retention', 'Measure return behavior after an event.'],
    ['paths', 'Paths', 'Explore immediate next events after an anchor.'],
    ['stickiness', 'Stickiness', 'Measure the distribution of active days.'],
    ['multi-trend', 'Multi-event trends', 'Compare series, measures and public property filters.'],
    ['journey', 'Journeys', 'Explore ordered multi-step paths after an anchor.'],
    ['retention-matrix', 'Retention matrix', 'Compare daily acquisition cohorts.'],
    ['lifecycle', 'Lifecycle', 'Track new, returning, dormant and resurrected activity.'],
  ];
  return (
    <div className="miner-workspace">
      <section className="panel" id="miner-insights">
        <FeatureOverview
          title="Miner"
          scope="Product intelligence"
          description="Choose a reporting window, build an analysis and explore the results. Counts below reflect the loaded inventory, not event volume."
          metrics={[
            { label: 'Event definitions', value: inventory?.events.length ?? '—' },
            { label: 'Cohorts', value: inventory?.cohorts.length ?? '—' },
            { label: 'Saved reports', value: inventory?.reports.length ?? '—' },
          ]}
        />
        <nav className="miner-navigation" aria-label="Miner workspaces">
          {[
            ['overview', 'Overview'],
            ['insights', 'Insights'],
            ['library', 'Saved insights'],
            ['events', 'Event explorer'],
            ['subjects', 'Subject inspection'],
            ['boards', 'Boards'],
            ['dashboards', 'Product KPIs'],
            ['audiences', 'Cohorts & flags'],
            ['experiments', 'Experiments'],
            ['growth', 'Growth'],
            ['rules', 'Alerts & subscriptions'],
          ]
            .filter(
              ([id]) => id !== 'dashboards' || inventory?.events.includes('product.active.v1'),
            )
            .map(([id, label]) => (
              <button
                type="button"
                key={id}
                aria-current={view === id ? 'page' : undefined}
                onClick={() => setView(id)}
              >
                {label}
              </button>
            ))}
        </nav>
        {inventory && view === 'overview' && (
          <section>
            <h3>Product analytics overview</h3>
            <p>
              Explore registered events and saved insights, build dashboards, or configure recurring
              analytics checks.
            </p>
            <div className="feature-card-grid">
              {reportKinds.map(([id, label, description]) => (
                <article key={id} className="feature-card">
                  <h3>{label}</h3>
                  <p>{description}</p>
                  <Button
                    type="button"
                    onClick={() => {
                      editReport({ type: id });
                    }}
                  >
                    Open {label}
                  </Button>
                </article>
              ))}
            </div>
          </section>
        )}
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        <div hidden={view !== 'insights'}>
          <h3>Report filters</h3>
          {!inventory ? (
            error ? (
              <Button
                type="button"
                onClick={() => {
                  setError('');
                  void load().catch((cause) => setError(message(cause)));
                }}
              >
                Retry loading Miner
              </Button>
            ) : (
              <LoadingFeature label="Loading product intelligence…" />
            )
          ) : (
            <>
              <datalist id="miner-events">
                {inventory.events.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
              <div className="actions miner-presets" aria-label="Date range presets">
                {[7, 14, 30, 90].map((days) => (
                  <Button key={days} type="button" variant="outlined" onClick={() => preset(days)}>
                    Last {days} days
                  </Button>
                ))}
              </div>
              <div className="fields">
                <label className="field">
                  Start day (UTC)
                  <input
                    type="date"
                    value={from}
                    onChange={(event) => setFrom(event.target.value)}
                  />
                </label>
                <label className="field">
                  Through day (UTC)
                  <input
                    type="date"
                    value={through}
                    onChange={(event) => setThrough(event.target.value)}
                  />
                </label>
                <label className="field">
                  Report cohort
                  <select value={cohort} onChange={(event) => setCohort(event.target.value)}>
                    <option value="">All subjects</option>
                    {inventory.cohorts.map(({ id }) => (
                      <option key={id}>{id}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="field">
                <span>
                  <input
                    type="checkbox"
                    checked={compare}
                    onChange={(event) => setCompare(event.target.checked)}
                  />{' '}
                  Compare preceding equal-length period (single report execution only)
                </span>
              </label>
              <div className="miner-report-types" aria-label="Insight types">
                {reportKinds.map(([id, label, description]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={type === id}
                    onClick={() => setType(id)}
                  >
                    <strong>{label}</strong>
                    <span>{description}</span>
                  </button>
                ))}
              </div>
              <form
                key={editorRevision}
                id="miner-builder"
                className="feature-form miner-builder"
                onSubmit={(event) => {
                  const preview =
                    (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') ===
                    'preview';
                  return reportForm.submit(async (form) => {
                    const report = {
                      id: text(form, 'id'),
                      type,
                      event: text(form, 'event'),
                      property: text(form, 'property') || undefined,
                      steps: text(form, 'steps')
                        .split(',')
                        .map((step) => step.trim()),
                      first: text(form, 'first'),
                      returning: text(form, 'returning'),
                      days: Number(form.get('days')),
                      ...(type === 'multi-trend'
                        ? {
                            series: JSON.parse(text(form, 'series')),
                            formula: text(form, 'formula') || undefined,
                            expression: text(form, 'expression') || undefined,
                          }
                        : {}),
                      ...(type === 'journey'
                        ? {
                            depth: Number(form.get('depth')),
                            withinMinutes: Number(form.get('withinMinutes')),
                          }
                        : {}),
                      ...(type === 'funnel' && text(form, 'withinMinutes')
                        ? { withinMinutes: Number(form.get('withinMinutes')) }
                        : {}),
                      ...(type === 'lifecycle' ? { interval: text(form, 'interval') } : {}),
                    };
                    if (!preview) await apply({ action: 'save-report', report }, true);
                    if (report.type === 'funnel') {
                      await apply({
                        action: 'compare-funnel',
                        steps: report.steps,
                        segments: segments.length ? segments : cohort ? [cohort] : [],
                        withinMinutes: report.withinMinutes,
                      });
                    } else {
                      await apply({ action: 'report', report });
                    }
                  })(event);
                }}
              >
                <fieldset disabled={reportForm.busy || reportRunning}>
                  <h3>Build a report</h3>
                  <div className="fields">
                    <label className="field">
                      Report ID
                      <input
                        name="id"
                        required
                        defaultValue={String(editing?.id ?? 'onboarding')}
                      />
                    </label>
                    <label className="field">
                      Report type
                      <select value={type} onChange={(event) => setType(event.target.value)}>
                        <option value="trend">Trends</option>
                        <option value="funnel">Funnel</option>
                        <option value="retention">Retention</option>
                        <option value="paths">Paths</option>
                        <option value="stickiness">Stickiness</option>
                        <option value="multi-trend">Multi-event trends</option>
                        <option value="journey">Journeys</option>
                        <option value="retention-matrix">Retention matrix</option>
                        <option value="lifecycle">Lifecycle</option>
                      </select>
                    </label>
                    {(type === 'trend' ||
                      type === 'paths' ||
                      type === 'stickiness' ||
                      type === 'journey' ||
                      type === 'lifecycle') && (
                      <>
                        <label className="field">
                          Event
                          <input
                            name="event"
                            list="miner-events"
                            defaultValue={String(editing?.event ?? '')}
                            required
                          />
                        </label>
                        {type === 'trend' && (
                          <label className="field">
                            Approved public breakdown property (optional)
                            <input name="property" defaultValue={String(editing?.property ?? '')} />
                          </label>
                        )}
                        {type === 'paths' && (
                          <p>
                            Immediate next event per subject within 30 minutes, not a full session
                            journey.
                          </p>
                        )}
                        {type === 'stickiness' && (
                          <p>Exact number of distinct UTC days each subject performed the event.</p>
                        )}
                        {type === 'journey' && (
                          <>
                            <label className="field">
                              Maximum journey events (including anchor)
                              <input
                                name="depth"
                                type="number"
                                min="2"
                                max="5"
                                defaultValue={Number(editing?.depth ?? 4)}
                                required
                              />
                            </label>
                            <label className="field">
                              Journey window (minutes)
                              <input
                                name="withinMinutes"
                                type="number"
                                min="1"
                                max="1440"
                                defaultValue={Number(editing?.withinMinutes ?? 30)}
                                required
                              />
                            </label>
                            <p>
                              One sequence per subject from the first observed anchor. Short
                              sequences can be right-censored.
                            </p>
                          </>
                        )}
                        {type === 'lifecycle' && (
                          <>
                            <label className="field">
                              Lifecycle interval
                              <select
                                name="interval"
                                defaultValue={String(editing?.interval ?? 'day')}
                              >
                                <option value="day">Daily UTC</option>
                                <option value="week">Weekly UTC (Monday)</option>
                              </select>
                            </label>
                            <p>
                              New means first observed in the selected complete periods, not
                              lifetime acquisition.
                            </p>
                          </>
                        )}
                      </>
                    )}
                    {type === 'funnel' && (
                      <>
                        <label className="field">
                          Ordered events, separated by commas
                          <input
                            name="steps"
                            defaultValue={
                              Array.isArray(editing?.steps) ? editing.steps.join(', ') : ''
                            }
                            required
                          />
                        </label>
                        <label className="field">
                          Conversion window (minutes, optional)
                          <input
                            name="withinMinutes"
                            type="number"
                            min="1"
                            max="129600"
                            defaultValue={
                              typeof editing?.withinMinutes === 'number'
                                ? editing.withinMinutes
                                : ''
                            }
                            placeholder="Entire report window"
                          />
                        </label>
                        <fieldset>
                          <legend>Compare up to four cohorts (all subjects is the baseline)</legend>
                          {inventory.cohorts.map(({ id }) => (
                            <label key={id}>
                              <input
                                type="checkbox"
                                checked={segments.includes(id)}
                                disabled={!segments.includes(id) && segments.length >= 4}
                                onChange={(event) =>
                                  setSegments((current) =>
                                    event.target.checked
                                      ? [...current, id]
                                      : current.filter((value) => value !== id),
                                  )
                                }
                              />
                              {id}
                            </label>
                          ))}
                        </fieldset>
                      </>
                    )}
                    {(type === 'retention' || type === 'retention-matrix') && (
                      <>
                        <label className="field">
                          First event
                          <input
                            name="first"
                            list="miner-events"
                            defaultValue={String(editing?.first ?? '')}
                            required
                          />
                        </label>
                        <label className="field">
                          Return event
                          <input
                            name="returning"
                            list="miner-events"
                            defaultValue={String(editing?.returning ?? '')}
                            required
                          />
                        </label>
                        <label className="field">
                          Retention days
                          <input
                            name="days"
                            type="number"
                            min="1"
                            max={type === 'retention-matrix' ? 30 : 90}
                            defaultValue={Number(editing?.days ?? 7)}
                            required
                          />
                        </label>
                      </>
                    )}
                  </div>
                  {type === 'multi-trend' && (
                    <AdvancedTrendFields inventory={inventory} editing={editing} />
                  )}
                  {reportForm.error && <p role="alert">{reportForm.error}</p>}
                  <div className="actions">
                    <Button type="submit" value="preview" variant="outlined">
                      Run insight
                    </Button>
                    <Button type="submit">Save and run report</Button>
                    <Button type="button" variant="text" onClick={() => editReport()}>
                      New insight
                    </Button>
                  </div>
                </fieldset>
              </form>
              {reportRunning && (
                <Button onClick={() => activeReport.current?.abort()}>Cancel running report</Button>
              )}
              {result && (
                <>
                  <label className="field">
                    Trend chart style
                    <select
                      value={chartStyle}
                      onChange={(event) => setChartStyle(event.target.value as typeof chartStyle)}
                    >
                      <option value="line">Line</option>
                      <option value="bar">Bar</option>
                      <option value="table">Table only</option>
                    </select>
                  </label>
                  <p className="muted">
                    Result window: {resultWindow?.from} – {resultWindow?.through} UTC ·{' '}
                    {resultWindow?.cohort}
                  </p>
                  <MinerResults result={result} chartStyle={chartStyle} />
                  <Button
                    type="button"
                    variant="outlined"
                    onClick={() =>
                      downloadAnalytics('miner-insight.json', { window: resultWindow, ...result })
                    }
                  >
                    Export aggregate insight
                  </Button>
                  <Button
                    type="button"
                    variant="outlined"
                    onClick={() =>
                      downloadInsightCsv('miner-insight.csv', { window: resultWindow, ...result })
                    }
                  >
                    Export insight CSV
                  </Button>
                </>
              )}
              {previousResult && result && (
                <section>
                  <h3>Preceding equal-length period</h3>
                  <MinerResults result={previousResult} chartStyle={chartStyle} />
                </section>
              )}
              {result?.kind === 'experiment' && experimentId && (
                <Button onClick={() => run({ action: 'experiment-export', id: experimentId })}>
                  Export aggregate experiment results for selected window
                </Button>
              )}
            </>
          )}
        </div>
        {inventory && (
          <>
            <section hidden={view !== 'library'} id="miner-library" className="miner-library">
              <h3>Saved reports</h3>
              <label className="field">
                Search saved reports
                <input
                  type="search"
                  value={reportSearch}
                  onChange={(event) => setReportSearch(event.target.value)}
                />
              </label>
              {!inventory.reports.length && (
                <p className="muted">No saved reports yet. Build a report above.</p>
              )}
              <ul className="rows feature-inventory">
                {inventory.reports
                  .filter((report) =>
                    [report.id, report.type].some((value) =>
                      String(value).toLowerCase().includes(reportSearch.trim().toLowerCase()),
                    ),
                  )
                  .map((report) => (
                    <li key={String(report.id)}>
                      <span>
                        {String(report.id)} · {String(report.type)}
                      </span>
                      <div className="actions">
                        <Button
                          type="button"
                          variant="outlined"
                          disabled={reportRunning}
                          onClick={() => editReport(report)}
                        >
                          Edit report
                        </Button>
                        <Button
                          disabled={reportRunning}
                          variant="outlined"
                          onClick={() => {
                            setView('insights');
                            run({ action: 'report', report });
                          }}
                        >
                          Run report
                        </Button>
                      </div>
                    </li>
                  ))}
              </ul>
            </section>
            <section hidden={view !== 'events'} id="miner-events-catalog" className="miner-library">
              <h3>Event definitions</h3>
              <p>
                Governed event definitions and approved public properties. Explore aggregate
                activity; raw payloads are not exposed. Authorized privacy operators can use
                targeted subject inspection separately.
              </p>
              <label className="field">
                Search event definitions
                <input
                  type="search"
                  value={eventSearch}
                  onChange={(event) => setEventSearch(event.target.value)}
                />
              </label>
              <ul className="rows feature-inventory">
                {inventory.events
                  .filter((name) => name.toLowerCase().includes(eventSearch.trim().toLowerCase()))
                  .map((name) => (
                    <li key={name}>
                      <div>
                        <code>{name}</code>
                        {(inventory.publicDimensions ?? [])
                          .filter((dimension) => dimension.event === name)
                          .map((dimension) => (
                            <p key={dimension.property}>
                              {dimension.property}: {dimension.values.join(', ')}
                            </p>
                          ))}
                      </div>
                      <Button
                        type="button"
                        variant="outlined"
                        onClick={() =>
                          editReport({
                            type: 'multi-trend',
                            series: [{ event: name, measure: 'subjects' }],
                          })
                        }
                      >
                        Explore event
                      </Button>
                    </li>
                  ))}
              </ul>
            </section>
          </>
        )}
      </section>
      {inventory && (
        <>
          {inventory.events.includes('product.active.v1') && (
            <div hidden={view !== 'dashboards'} id="miner-dashboards">
              <ProductAnalytics request={request} />
            </div>
          )}
          <div hidden={view !== 'audiences'} id="miner-audiences">
            <MinerTargeting inventory={inventory} apply={apply} />
          </div>
          <div hidden={view !== 'experiments'} id="miner-experiments">
            <MinerExperiments inventory={inventory} apply={apply} run={run} />
          </div>
          <div hidden={view !== 'growth'} id="miner-growth">
            <GrowthManagement request={request} />
          </div>
          {view === 'boards' && <AnalyticsBoards request={request} inventory={inventory} />}
          {view === 'rules' && <AnalyticsRules request={request} inventory={inventory} />}
          {view === 'subjects' && <SubjectExplorer request={request} />}
        </>
      )}
    </div>
  );
}
