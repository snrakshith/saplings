export interface BarDatum {
  label: string;
  value: number;
}

export interface Point {
  label: string;
  value: number;
}

export interface SeriesChartProps {
  onSelect?: (point: Point, index: number) => void;
  data: readonly Point[];
  title: string;
  width?: number;
  height?: number;
}
export interface DonutChartProps {
  onSelect?: (point: Point, index: number) => void;
  data: readonly Point[];
  title: string;
  size?: number;
}
export interface ScatterChartProps {
  onSelect?: (point: import('./scatter-types.js').ScatterPoint, index: number) => void;
  data: readonly import('./scatter-types.js').ScatterPoint[];
  title: string;
  width?: number;
  height?: number;
}

export interface ChartValuesProps<T> {
  data: readonly T[];
  label: (point: T) => string;
  onSelect?: (point: T, index: number) => void;
}

export interface LineSeries {
  id: string;
  label: string;
  values: readonly number[];
  color?: string;
}

export interface MultiLineChartProps {
  title: string;
  labels: readonly string[];
  series: readonly LineSeries[];
  width?: number;
  height?: number;
}
