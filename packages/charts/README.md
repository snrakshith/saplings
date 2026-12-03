# @saplings/charts

An accessible, dependency-light React bar chart for nonnegative values.

## Install

```bash
npm install @saplings/charts react
```

## Quick start

```tsx
import { BarChart } from '@saplings/charts';

const view = <BarChart title="Projects by team" data={[
  { label: 'Engineering', value: 4 }, { label: 'Design', value: 2 },
]} />;
```

## API and operational notes

The SVG has a text alternative and an accompanying list of values. Values must be finite and nonnegative. Bar charts do not support negative values, interactive tooltips; use the line chart for signed series.

## Validation

Run the workspace build and `pnpm test` after making changes. Confirm application-specific behavior and accessibility in the consuming environment.

## Line and donut charts

```tsx
import { LineChart, DonutChart } from '@saplings/charts';

const data = [{ label: 'January', value: 2 }, { label: 'February', value: 5 }];
const trend = <LineChart title="Monthly activity" data={data} />;
const shares = <DonutChart title="Activity share" data={data} />;
```

Line charts support negative values. Donut charts accept finite nonnegative
values, including zero totals. Both provide a list of exact values; configure
dimensions and test contrast in the consuming application.

`ScatterChart` plots finite `{ label, x, y }` points and includes an
accessible text list of values. The SVG scales down in narrower containers.

## Responsive area charts

```tsx
import { AreaChart } from '@saplings/charts';
<AreaChart title="Net movement" width={640} height={240}
  data={[{ label: 'Monday', value: -3 }, { label: 'Tuesday', value: 5 }]} />
```

Bar, line, area, donut and scatter plots fit narrower containers while preserving aspect ratio. Width and height set the intrinsic size. The area fills to zero for signed values, and the accompanying list exposes exact values to assistive technology.

Pass `onSelect={(point, index) => openDetail(point)}` to enable keyboard-accessible selection from the chart’s value list.

## Multiple line series

`MultiLineChart` compares aligned categories using a shared signed scale, a visual legend, and a semantic table of exact values. Provide unique series IDs and one finite value per category. Set distinct colors for more than five series; verify contrast in the consuming application. The component supports up to 20 series and 10,000 categories, but large tables require application-specific performance testing.

## Visualize application metrics

1. Choose the chart according to data semantics: bar for nonnegative category comparisons, line for signed trends, donut for nonnegative shares, scatter for x/y values.
2. Prepare finite numeric values and understandable labels before rendering. Supply a meaningful title and keep the accessible value list available.
3. Do not turn missing data into zero without a product decision. Test empty or all-zero data, negative values where supported, small viewports and contrast.
