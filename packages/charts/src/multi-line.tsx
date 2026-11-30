import type { MultiLineChartProps } from './types.js';

const dashes = ['none', '6 3', '2 3', '8 3 2 3', '10 4'];

export function MultiLineChart({
  title,
  labels,
  series,
  width = 480,
  height = 240,
}: MultiLineChartProps) {
  if (
    !Number.isFinite(width) ||
    width <= 0 ||
    !Number.isFinite(height) ||
    height <= 0 ||
    series.length > 20 ||
    labels.length > 10000 ||
    new Set(series.map((item) => item.id)).size !== series.length ||
    series.some(
      (item) =>
        !item.id ||
        item.values.length !== labels.length ||
        item.values.some((value) => !Number.isFinite(value)),
    )
  )
    throw new Error('Invalid multi-series chart');
  let low = 0;
  let high = 0;
  for (const item of series)
    for (const value of item.values) {
      low = Math.min(low, value);
      high = Math.max(high, value);
    }
  const range = high - low || 1;
  if (!Number.isFinite(range)) throw new Error('Invalid chart range');
  const y = (value: number) => height - ((value - low) / range) * height;
  const x = (index: number) =>
    labels.length < 2 ? width / 2 : (index / (labels.length - 1)) * width;
  return (
    <figure>
      <figcaption>{title}</figcaption>
      <svg
        role="img"
        aria-label={title}
        viewBox={`0 0 ${width} ${height}`}
        width={width}
        height={height}
        style={{ maxWidth: '100%', height: 'auto', display: 'block' }}
      >
        <line x1={0} x2={width} y1={y(0)} y2={y(0)} stroke="currentColor" opacity={0.3} />
        {series.map((item, index) => (
          <g key={item.id}>
            <title>{item.label}</title>
            <polyline
              fill="none"
              stroke={item.color ?? 'currentColor'}
              strokeWidth={2}
              strokeDasharray={dashes[index % dashes.length]}
              points={item.values.map((value, i) => `${x(i)},${y(value)}`).join(' ')}
            />
            {item.values.length === 1 && (
              <circle cx={x(0)} cy={y(item.values[0])} r={3} fill={item.color ?? 'currentColor'} />
            )}
          </g>
        ))}
      </svg>
      <ul aria-label="Series legend">
        {series.map((item, index) => (
          <li key={item.id}>
            <svg width={32} height={12} aria-hidden="true">
              <line
                x1={0}
                x2={32}
                y1={6}
                y2={6}
                stroke={item.color ?? 'currentColor'}
                strokeWidth={2}
                strokeDasharray={dashes[index % dashes.length]}
              />
            </svg>{' '}
            {item.label}
          </li>
        ))}
      </ul>
      <table>
        <caption>{title} values</caption>
        <thead>
          <tr>
            <th scope="col">Category</th>
            {series.map((item) => (
              <th key={item.id} scope="col">
                {item.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((label, index) => (
            <tr key={index}>
              <th scope="row">{label}</th>
              {series.map((item) => (
                <td key={item.id}>{item.values[index]}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
