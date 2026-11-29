export type IconNode = readonly [
  'path' | 'circle' | 'rect' | 'line' | 'ellipse' | 'polyline' | 'polygon',
  Readonly<Record<string, string | number>>,
];
