type Cell = string | number | null;
type Observed = { from: number; to: number };
const observedLabel = (range: Observed) => range.from >= range.to ? 'No complete observed periods' : 'Complete UTC periods: ' + new Date(range.from).toISOString().slice(0, 10) + ' to ' + new Date(range.to).toISOString().slice(0, 10) + ' (exclusive)';
export type Result =
  | {
      kind: 'trends';
      data: { total: number; unique: number; groups: { key: string; count: number }[] };
    }
  | { kind: 'multi-trend'; data: { series: { event: string; measure: string; filters?: { property: string; values: string[] }[] }[]; formula: string | null; points: { date: string; values: number[]; formula: number | null }[]; observed: Observed } }
  | { kind: 'journey'; data: { anchor: string; depth: number; withinMinutes: number; subjects: number; paths: { steps: string[]; users: number }[]; truncated: boolean } }
  | { kind: 'retention-matrix'; data: { days: number; matrix: { date: string; subjects: number; cells: { day: number; users: number | null; rate: number | null }[] }[]; observed: Observed } }
  | { kind: 'lifecycle'; data: { event: string; interval: string; points: { date: string; active: number; newToWindow: number; returning: number; resurrected: number; dormant: number }[]; observed: Observed } }
  | { kind: 'paths'; data: { anchor: string; subjects: number; withNextEvent: number; withoutNextEvent: number; transitions: { event: string; users: number }[]; truncated: boolean } }
  | { kind: 'stickiness'; data: { event: string; subjects: number; distribution: { days: number; users: number; rate: number }[] } }
  | { kind: 'funnel'; data: { name: string; users: number }[] }
  | {
      kind: 'comparison';
      data: {
        baseline: { name: string; users: number }[];
        cohorts: { id: string; steps: { name: string; users: number }[] }[];
      };
    }
  | {
      kind: 'retention';
      data: { cohort: number; days: { day: number; users: number; rate: number | null }[] };
    }
  | {
      kind: 'experiment';
      data: {
        variants: { variant: string; exposed: number; converted: number; rate: number | null }[];
        lift: number | null;
        confidence?: { sampleSize: number; method: string; limitation: string };
      };
    };

const percent = (rate: number | null) => (rate === null ? '—' : (rate * 100).toFixed(1) + '%');

function Table({ columns, rows }: { columns: string[]; rows: Cell[][] }) {
  if (!rows.length) return <p>No activity in the selected period.</p>;
  return (
    <div className="feature-table-scroll" role="region" aria-label="Insight data table" tabIndex={0}><table className="miner-results-table">
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column} scope="col">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(([name, ...values], index) => (
          <tr key={index}>
            <th scope="row">{name}</th>
            {values.map((value, column) => (
              <td key={column}>{value}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table></div>
  );
}

function FunnelChart({
  label,
  steps,
}: {
  label: string;
  steps: { name: string; users: number }[];
}) {
  const initial = steps[0]?.users ?? 0;
  return (
    <section className="feature-chart" aria-label={label}>
      <h4>{label}</h4>
      {steps.map((step, index) => {
        const previous = index ? steps[index - 1].users : initial;
        return (
          <div key={index}>
            <p>
              {step.name}: {step.users} reached · {percent(initial ? step.users / initial : null)}{' '}
              overall · {percent(previous ? (previous - step.users) / previous : null)} step
              drop-off
            </p>
            <meter
              min={0}
              max={initial || 1}
              value={step.users}
              aria-label={step.name + ' reached'}
            />
          </div>
        );
      })}
    </section>
  );
}

function Bars({ label, rows, max }: { label: string; rows: { name: string; value: number }[]; max?: number }) {
  const ceiling = Math.max(1, max ?? Math.max(0, ...rows.map((row) => row.value)));
  return <section className="miner-bars" aria-label={label}>
    {rows.map((row, index) => <div key={index} className="miner-bar-row"><span>{row.name}</span><div className="miner-bar-track" aria-hidden="true"><div style={{ width: (row.value / ceiling * 100) + '%' }} /></div><strong>{row.value.toLocaleString()}</strong></div>)}
  </section>;
}
function LineChart({ label, rows, ceiling, percentage = false }: {
  label: string;
  rows: { name: string; value: number | null }[];
  ceiling?: number;
  percentage?: boolean;
}) {
  const max = Math.max(1, ceiling ?? Math.max(0, ...rows.map((row) => row.value ?? 0)));
  const width = 640, height = 230, left = 58, right = 20, top = 18, bottom = 34;
  const x = (index: number) => left + (width - left - right) * index / Math.max(1, rows.length - 1);
  const y = (value: number) => top + (height - top - bottom) * (1 - value / max);
  const format = (value: number) => percentage ? (value * 100).toFixed(0) + '%' : Number(value.toFixed(1)).toLocaleString();
  let previous: number | null = null;
  const segments: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const value = rows[i].value;
    if (value === null) { previous = null; continue; }
    if (previous !== null) segments.push('M ' + x(i - 1) + ' ' + y(previous) + ' L ' + x(i) + ' ' + y(value));
    previous = value;
  }
  if (!rows.some((row) => row.value !== null)) return <p>No observed values in this period.</p>;
  return (
    <figure className="miner-line-chart" aria-label={label}>
      <figcaption>{label}</figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label + '; exact values are listed in the accompanying table'}>
        {[0, 0.25, 0.5, 0.75, 1].map((fraction) => <g key={fraction}>
          <line x1={left} x2={width - right} y1={y(max * fraction)} y2={y(max * fraction)} className="miner-grid-line" />
          <text x={left - 8} y={y(max * fraction) + 4} textAnchor="end">{format(max * fraction)}</text>
        </g>)}
        <path d={segments.join(' ')} className="miner-series-line" fill="none" />
        {rows.map((row, i) => row.value !== null && <circle key={i} cx={x(i)} cy={y(row.value)} r={rows.length > 40 ? 2 : 3.5} className="miner-series-dot"><title>{row.name}: {format(row.value)}</title></circle>)}
        {rows.map((row, i) => (i === 0 || i === rows.length - 1 || (rows.length > 3 && i === Math.floor(rows.length / 2))) && <text key={i} x={x(i)} y={height - 10} textAnchor={i === 0 ? 'start' : i === rows.length - 1 ? 'end' : 'middle'}>{row.name}</text>)}
      </svg>
    </figure>
  );
}
function ResultTable({ result, chartStyle }: { result: Result; chartStyle: 'line' | 'bar' | 'table' }) {
  switch (result.kind) {
    case 'trends':
      return (
        <>
          <p>
            {result.data.total} {result.data.total === 1 ? 'event' : 'events'} ·{' '}
            {result.data.unique} unique {result.data.unique === 1 ? 'subject' : 'subjects'}
          </p>
          {chartStyle !== 'table' && (chartStyle === 'line' && result.data.groups.length > 0 && result.data.groups.every((row) => /^\d{4}-\d{2}-\d{2}$/.test(row.key))
            ? <LineChart label="Event volume over observed days" rows={result.data.groups.map((row) => ({ name: row.key, value: row.count }))} />
            : <Bars label="Event volume chart" rows={result.data.groups.map((row) => ({ name: row.key, value: row.count }))} />)}
          <Table
            columns={['Day or property value', 'Events']}
            rows={result.data.groups.map((row) => [row.key, row.count])}
          />
        </>
      );
    case 'multi-trend': {
      const data = result.data;
      const labels = data.series.map((item, index) => String.fromCharCode(65 + index) + ': ' + item.event + ' (' + item.measure + ')');
      return <>
        <p>{observedLabel(data.observed)}</p>
        {data.series.map((item, index) => <section key={index}>
          {chartStyle === 'line' && <LineChart label={labels[index]} rows={data.points.map((point) => ({ name: point.date, value: point.values[index] }))} />}
          {chartStyle === 'bar' && <Bars label={labels[index]} rows={data.points.map((point) => ({ name: point.date, value: point.values[index] }))} />}
          {item.filters?.map((filter) => <p key={filter.property} className="muted">{filter.property}: {filter.values.join(', ')}</p>)}
        </section>)}
        {data.formula && <p>Formula: {data.formula === 'sum' ? 'A + B' : data.formula === 'difference' ? 'A − B' : 'A ÷ B'}. Null means undefined.</p>}
        <Table columns={['Day', ...labels, ...(data.formula ? ['Formula'] : [])]} rows={data.points.map((point) => [point.date, ...point.values, ...(data.formula ? [point.formula === null ? '—' : Number(point.formula.toFixed(4))] : [])])} />
      </>;
    }
    case 'journey':
      return <>
        <p>{result.data.subjects} distinct anchor subjects · up to {result.data.depth} events · {result.data.withinMinutes} minutes from first anchor.</p>
        <Bars label="Observed multi-step journeys" max={result.data.subjects} rows={result.data.paths.map((path) => ({ name: path.steps.join(' → '), value: path.users }))} />
        <Table columns={['Observed journey', 'Distinct subjects', 'Share']} rows={result.data.paths.map((path) => [path.steps.join(' → '), path.users, percent(result.data.subjects ? path.users / result.data.subjects : null)])} />
        <p>One first-anchor sequence per subject. Short sequences may reflect the observation boundary. {result.data.truncated && 'Top 30 paths shown.'}</p>
      </>;
    case 'retention-matrix': {
      const data = result.data;
      return <>
        <p>{observedLabel(data.observed)}. Cohorts start on the first observed qualifying event; the starting event itself does not count as a return.</p>
        {!data.matrix.length ? <p>No qualifying cohorts in complete observed periods.</p> :
          <div className="feature-table-scroll" role="region" aria-label="Retention cohort matrix" tabIndex={0}>
            <table className="miner-matrix"><thead><tr><th scope="col">Cohort (UTC)</th><th scope="col">Subjects</th>{Array.from({ length: data.days + 1 }, (_, day) => <th key={day} scope="col">D{day}</th>)}</tr></thead>
              <tbody>{data.matrix.map((row) => <tr key={row.date}><th scope="row">{row.date}</th><td>{row.subjects}</td>{row.cells.map((cell) => <td key={cell.day} data-intensity={cell.rate === null ? 'unknown' : Math.ceil(cell.rate * 4)} title={cell.users === null ? 'Not fully observed' : cell.users + ' returned'}>{percent(cell.rate)}</td>)}</tr>)}</tbody>
            </table>
          </div>}
        <p className="muted">— = not fully observed. 0% = a complete period with no returns.</p>
      </>;
    }
    case 'lifecycle': {
      const data = result.data;
      return <>
        <p>{observedLabel(data.observed)} · {data.interval === 'week' ? 'Weekly (Monday)' : 'Daily'} · {data.event}</p>
        <LineChart label="Active subjects" rows={data.points.map((point) => ({ name: point.date, value: point.active }))} />
        <Table columns={['Period', 'Active', 'New to window', 'Returning', 'Resurrected', 'Dormant']} rows={data.points.map((point) => [point.date, point.active, point.newToWindow, point.returning, point.resurrected, point.dormant])} />
        <p className="muted">Returning = active in the preceding period. Resurrected = active before the preceding period, but not in it. Dormant = previously active, now inactive. New is relative to the observed window, not lifetime history.</p>
      </>;
    }
    case 'paths':
      return <><p>{result.data.subjects} anchor subjects · {result.data.withNextEvent} with a next event · {result.data.withoutNextEvent} without one observed</p><Bars label="Next event transitions" max={result.data.subjects} rows={result.data.transitions.map((row) => ({ name: row.event, value: row.users }))} /><Table columns={['Next event', 'Distinct subjects']} rows={result.data.transitions.map((row) => [row.event, row.users])} /><p>Subjects can follow multiple transitions. Counts are not additive. {result.data.truncated && 'Showing the top 20 transitions.'}</p></>;
    case 'stickiness':
      return <><p>{result.data.subjects} subjects performed {result.data.event}.</p><Bars label="Active days distribution" max={result.data.subjects} rows={result.data.distribution.map((row) => ({ name: row.days + ' days', value: row.users }))} /><Table columns={['Active days', 'Subjects', 'Share']} rows={result.data.distribution.map((row) => [row.days, row.users, percent(row.rate)])} /></>;
    case 'funnel':
      return <FunnelChart label="Selected population" steps={result.data} />;
    case 'comparison':
      return (
        <>
          <FunnelChart label="All subjects" steps={result.data.baseline} />
          {result.data.cohorts.map((cohort) => (
            <FunnelChart key={cohort.id} label={cohort.id} steps={cohort.steps} />
          ))}
          <p>Cohorts may overlap; do not add their counts.</p>
        </>
      );
    case 'retention':
      return (
        <>
          <p>{result.data.cohort} subjects reached the first event.</p>
          <LineChart label="Return rate by day" ceiling={1} percentage rows={result.data.days.map((row) => ({ name: 'Day ' + row.day, value: row.rate }))} />
          <Table
            columns={['Days since first event', 'Returned', 'Retention']}
            rows={result.data.days.map((row) => [row.day, row.users, percent(row.rate)])}
          />
        </>
      );
    case 'experiment':
      return (
        <>
          <p>
            {result.data.lift === null
              ? 'Lift requires exposure in both variants.'
              : 'Absolute lift ' + (result.data.lift * 100).toFixed(1) + ' percentage points'}
          </p>
          {result.data.confidence && (
            <p>
              Sample size: {result.data.confidence.sampleSize} · {result.data.confidence.method}.{' '}
              {result.data.confidence.limitation}
            </p>
          )}
          <Table
            columns={['Variant', 'Exposed', 'Converted', 'Conversion rate']}
            rows={result.data.variants.map((row) => [
              row.variant,
              row.exposed,
              row.converted,
              percent(row.rate),
            ])}
          />
        </>
      );
  }
}

export function MinerResults({ result, chartStyle = 'line' }: { result: Result; chartStyle?: 'line' | 'bar' | 'table' }) {
  return (
    <section className="feature-results" aria-label="Miner results" aria-live="polite">
      <h3>Results</h3>
      <ResultTable result={result} chartStyle={chartStyle} />
    </section>
  );
}
