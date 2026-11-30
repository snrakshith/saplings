import type { ScatterPoint } from './scatter-types.js';
/** Scatter plot with a textual equivalent for assistive technology. */
export function ScatterChart({
  data,
  title,
  width = 480,
  height = 240,
}: {
  data: readonly ScatterPoint[];
  title: string;
  width?: number;
  height?: number;
}) {
  if (
    !Number.isFinite(width) ||
    width <= 0 ||
    !Number.isFinite(height) ||
    height <= 0 ||
    data.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))
  )
    throw new Error('Invalid chart data or dimensions');
  const bounds = data.reduce(
    (b, p) => ({
      minX: Math.min(b.minX, p.x),
      maxX: Math.max(b.maxX, p.x),
      minY: Math.min(b.minY, p.y),
      maxY: Math.max(b.maxY, p.y),
    }),
    { minX: 0, maxX: 0, minY: 0, maxY: 0 },
  );
  const xRange = bounds.maxX - bounds.minX || 1;
  const yRange = bounds.maxY - bounds.minY || 1;
  if (!Number.isFinite(xRange) || !Number.isFinite(yRange)) throw new Error('Invalid chart range');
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
        {data.map((point, index) => (
          <circle
            key={index}
            cx={((point.x - bounds.minX) / xRange) * width}
            cy={height - ((point.y - bounds.minY) / yRange) * height}
            r="3"
            fill="currentColor"
          >
            <title>
              {point.label}: {point.x}, {point.y}
            </title>
          </circle>
        ))}
      </svg>
      <ul>
        {data.map((point, index) => (
          <li key={index}>
            {point.label}: {point.x}, {point.y}
          </li>
        ))}
      </ul>
    </figure>
  );
}
