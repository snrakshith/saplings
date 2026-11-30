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

The SVG has a text alternative and an accompanying list of values. Values must be finite and nonnegative. Bar charts do not support negative values, interactive tooltips or automatic responsive layout; use the line chart for signed series.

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
accessible text list of values. Layout remains caller-sized.
