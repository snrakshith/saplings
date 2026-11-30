import { ChartValues } from './values.js';
import type { SeriesChartProps } from './types.js';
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
  const low = data.reduce((min, p) => Math.min(min, p.value), 0);
  const high = data.reduce((max, p) => Math.max(max, p.value), 0);
  const range = high - low || 1;
  if (!Number.isFinite(range)) throw new Error('Invalid chart range');
  return {
    zero: height + (low / range) * height,
    points: data.map((point, index) => ({
      x: data.length < 2 ? width / 2 : (index * width) / (data.length - 1),
      y: height - ((point.value - low) / range) * height,
    })),
  };
}
/** Accessible line chart including negative values and a textual data table. */
export function LineChart(props: SeriesChartProps) {
  return <Series {...props} area={false} />;
}
export function AreaChart(props: SeriesChartProps) {
  return <Series {...props} area />;
}
function Series({
  area,
  onSelect,
  data,
  title,
  width = 480,
  height = 240,
}: SeriesChartProps & { area: boolean }) {
  const { points, zero } = bounds(data, width, height);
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
        {area && points.length > 0 && (
          <polygon
            fill="currentColor"
            opacity={0.25}
            points={`${points[0].x},${zero} ${points.map((p) => p.x + ',' + p.y).join(' ')} ${points[points.length - 1].x},${zero}`}
          />
        )}
        <polyline
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          points={points.map(({ x, y }) => `${x},${y}`).join(' ')}
        />
      </svg>
      <ChartValues
        data={data}
        onSelect={onSelect}
        label={(point) => point.label + ': ' + point.value}
      />
    </figure>
  );
}
