import type { BarDatum } from './types.js';
export type { BarDatum } from './types.js';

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
