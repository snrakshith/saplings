import { validate } from './validate.mjs';

export const title = 'Checkout quote and discount';
export const fields = [
  {
    key: 'product',
    label: 'Product',
    type: 'text',
    sample: 'Course',
  },
  {
    key: 'quantity',
    label: 'Quantity',
    type: 'integer',
    sample: 2,
  },
  {
    key: 'unitMinor',
    label: 'Unit price (minor units)',
    type: 'integer',
    sample: 1000,
  },
  {
    key: 'discountPercent',
    label: 'Discount (%)',
    type: 'integer',
    sample: 10,
  },
];
export const sample = {
  product: 'Course',
  quantity: 2,
  unitMinor: 1000,
  discountPercent: 10,
};
export const metered = false;

export function prepare(value) {
  const input = validate(fields, value);
  if (input.quantity < 1 || input.discountPercent > 100) throw Error('Invalid quote');
  const subtotalMinor = input.quantity * input.unitMinor;
  if (!Number.isSafeInteger(subtotalMinor * 100)) throw Error('Quote exceeds limit');
  const discountMinor = Math.floor((subtotalMinor * input.discountPercent) / 100);
  return {
    product: input.product,
    subtotalMinor,
    discountMinor,
    totalMinor: subtotalMinor - discountMinor,
    currency: 'USD',
    status: 'quoted',
  };
}

/** Owner-managed lifecycle; never implies external payment, approval, or domain verification. */
export const transitions = {
  "quoted": [
    "saved",
    "withdrawn"
  ],
  "saved": [
    "withdrawn"
  ]
};
