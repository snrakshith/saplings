export interface BarDatum {
  label: string;
  value: number;
}
export function BarChart({
  data,
  title,
  width = 480,
  height = 240,
}: {
  data: readonly BarDatum[];
  title: string;
  width?: number;
  height?: number;
}) {
  if (
    !Number.isFinite(width) ||
    width <= 0 ||
    !Number.isFinite(height) ||
    height <= 0 ||
    data.some((item) => !Number.isFinite(item.value) || item.value < 0)
  )
    throw new Error('Invalid chart data or dimensions');
  const max = Math.max(1, ...data.map((item) => item.value));
  const slot = width / Math.max(1, data.length);
  return (
    <figure>
      <figcaption>{title}</figcaption>
      <svg
        role="img"
        aria-label={title}
        viewBox={`0 0 ${width} ${height}`}
        width={width}
        height={height}
      >
        {data.map((item, index) => {
          const barHeight = (item.value / max) * height;
          return (
            <rect
              key={index}
              x={index * slot}
              y={height - barHeight}
              width={slot * 0.8}
              height={barHeight}
              fill="currentColor"
            >
              <title>
                {item.label}: {item.value}
              </title>
            </rect>
          );
        })}
      </svg>
      <ul>
        {data.map((item, index) => (
          <li key={index}>
            {item.label}: {item.value}
          </li>
        ))}
      </ul>
    </figure>
  );
}

export interface Point {
  label: string;
  value: number;
}
function bounds(data: readonly Point[], width: number, height: number) {
  if (
    !Number.isFinite(width) ||
    width <= 0 ||
    !Number.isFinite(height) ||
    height <= 0 ||
    data.some((point) => !Number.isFinite(point.value))
  )
    throw new Error('Invalid chart data or dimensions');
  const low = Math.min(0, ...data.map((point) => point.value));
  const high = Math.max(0, ...data.map((point) => point.value));
  const range = high - low || 1;
  return data.map((point, index) => ({
    x: data.length < 2 ? width / 2 : (index * width) / (data.length - 1),
    y: height - ((point.value - low) / range) * height,
  }));
}
/** Accessible line chart including negative values and a textual data table. */
export function LineChart({
  data,
  title,
  width = 480,
  height = 240,
}: {
  data: readonly Point[];
  title: string;
  width?: number;
  height?: number;
}) {
  const points = bounds(data, width, height);
  return (
    <figure>
      <figcaption>{title}</figcaption>
      <svg
        role="img"
        aria-label={title}
        viewBox={`0 0 ${width} ${height}`}
        width={width}
        height={height}
      >
        <polyline
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          points={points.map(({ x, y }) => `${x},${y}`).join(' ')}
        />
      </svg>
      <ul>
        {data.map((p, index) => (
          <li key={index}>
            {p.label}: {p.value}
          </li>
        ))}
      </ul>
    </figure>
  );
}
/** Donut chart for nonnegative values. A textual list provides the exact values. */
export function DonutChart({
  data,
  title,
  size = 240,
}: {
  data: readonly Point[];
  title: string;
  size?: number;
}) {
  if (
    !Number.isFinite(size) ||
    size <= 0 ||
    data.some((item) => !Number.isFinite(item.value) || item.value < 0)
  )
    throw new Error('Invalid chart data or dimensions');
  const total = data.reduce((sum, item) => sum + item.value, 0);
  if (!Number.isFinite(total)) throw new Error('Invalid chart total');
  const colors = ['#2357a5', '#15744c', '#9a4c0d', '#894da5', '#ae3157', '#126c78'];
  let offset = 0;
  return (
    <figure>
      <figcaption>{title}</figcaption>
      <svg role="img" aria-label={title} viewBox="0 0 100 100" width={size} height={size}>
        {data.map((item, index) => {
          const length = total ? (item.value / total) * 100 : 0;
          const previous = offset;
          offset += length;
          return (
            <circle
              key={index}
              cx="50"
              cy="50"
              r={100 / (2 * Math.PI)}
              fill="none"
              stroke={colors[index % colors.length]}
              strokeWidth="12"
              pathLength="100"
              strokeDasharray={`${length} ${100 - length}`}
              strokeDashoffset={-previous}
              transform="rotate(-90 50 50)"
            >
              <title>
                {item.label}: {item.value}
              </title>
            </circle>
          );
        })}
      </svg>
      <ul>
        {data.map((p, index) => (
          <li key={index}>
            {p.label}: {p.value}
          </li>
        ))}
      </ul>
    </figure>
  );
}
