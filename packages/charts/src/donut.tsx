import { ChartValues } from './values.js';
import type { DonutChartProps } from './types.js';
/** Donut chart for nonnegative values. A textual list provides the exact values. */
export function DonutChart({ data, onSelect, title, size = 240 }: DonutChartProps) {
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
      <svg
        style={{ maxWidth: '100%', height: 'auto', display: 'block' }}
        role="img"
        aria-label={title}
        viewBox="0 0 100 100"
        width={size}
        height={size}
      >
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
      <ChartValues
        data={data}
        onSelect={onSelect}
        label={(point) => point.label + ': ' + point.value}
      />
    </figure>
  );
}
