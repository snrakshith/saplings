import { validate } from './validate.mjs';

export const title = 'Validated dataset and aggregate report';
export const fields = [
  {
    key: 'dataset',
    label: 'Dataset name',
    type: 'text',
    sample: 'Revenue',
  },
  {
    key: 'values',
    label: 'Comma-separated integers',
    type: 'text',
    sample: '10,20,30',
  },
];
export const sample = {
  dataset: 'Revenue',
  values: '10,20,30',
};
export const metered = false;

export function prepare(value) {
  const input = validate(fields, value);
  const parts = input.values.split(',');
  if (parts.length > 100 || parts.some((part) => !/^-?\d{1,8}$/.test(part.trim())))
    throw Error('Invalid dataset');
  const values = parts.map(Number);
  const sum = values.reduce((total, value) => total + value, 0);
  return {
    dataset: input.dataset,
    count: values.length,
    sum,
    min: Math.min(...values),
    max: Math.max(...values),
    mean: sum / values.length,
  };
}

/** Owner-managed lifecycle; never implies external payment, approval, or domain verification. */
export const transitions = {};
