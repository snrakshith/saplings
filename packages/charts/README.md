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

The SVG has a text alternative and an accompanying list of values. Values must be finite and nonnegative. This initial chart does not support negative values, time series, interactive tooltips or automatic responsive layout.

## Validation

Run the workspace build and `pnpm test` after making changes. Confirm application-specific behavior and accessibility in the consuming environment.
