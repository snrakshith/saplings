import type { ChartValuesProps } from './types.js';
export function ChartValues<T>({ data, label, onSelect }: ChartValuesProps<T>) {
  return (
    <ul>
      {data.map((point, index) => (
        <li key={index}>
          {onSelect ? (
            <button type="button" onClick={() => onSelect(point, index)}>
              {label(point)}
            </button>
          ) : (
            label(point)
          )}
        </li>
      ))}
    </ul>
  );
}
