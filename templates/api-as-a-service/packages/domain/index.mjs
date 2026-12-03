import { validate } from './validate.mjs';

export const title = 'SDK usage metering and replay protection';
export const fields = [
  {
    key: 'quantity',
    label: 'Usage units',
    type: 'integer',
    sample: 3,
  },
];
export const sample = {
  quantity: 3,
};
export const metered = true;

export function prepare(value) {
  const input = validate(fields, value);
  if (input.quantity < 1 || input.quantity > 1000) throw Error('Invalid quantity');
  return input;
}

/** Owner-managed lifecycle; never implies external payment, approval, or domain verification. */
export const transitions = {};
