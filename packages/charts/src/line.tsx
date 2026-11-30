import type { Point } from './types.js';
export type { Point } from './types.js';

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
