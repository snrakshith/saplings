import { ChartValues } from './values.js';
import type { SeriesChartProps } from './types.js';
export type { BarDatum } from './types.js';

export function BarChart({ data, onSelect, title, width = 480, height = 240 }: SeriesChartProps) {
  if (
    !Number.isFinite(width) ||
    width <= 0 ||
    !Number.isFinite(height) ||
    height <= 0 ||
    data.some((item) => !Number.isFinite(item.value) || item.value < 0)
  )
    throw new Error('Invalid chart data or dimensions');
  const max = data.reduce((max, p) => Math.max(max, p.value), 1);
  const slot = width / Math.max(1, data.length);
  return (
    <figure>
      <figcaption>{title}</figcaption>
      <svg
        style={{ maxWidth: '100%', height: 'auto', display: 'block' }}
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
      <ChartValues
        data={data}
        onSelect={onSelect}
        label={(point) => point.label + ': ' + point.value}
      />
    </figure>
  );
}
