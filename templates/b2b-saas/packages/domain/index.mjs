import { validate } from './validate.mjs';

export const title = 'Organization seat quote';
export const fields = [
  {
    key: 'organization',
    label: 'Organization',
    type: 'text',
    sample: 'Acme',
  },
  {
    key: 'seats',
    label: 'Seats',
    type: 'integer',
    sample: 5,
  },
  {
    key: 'unitMinor',
    label: 'Price per seat (minor units)',
    type: 'integer',
    sample: 1200,
  },
];
export const sample = {
  organization: 'Acme',
  seats: 5,
  unitMinor: 1200,
};
export const metered = false;

export function prepare(value) {
  const input = validate(fields, value);
  if (input.seats < 1) throw Error('Invalid seats');
  return {
    organization: input.organization,
    seats: input.seats,
    totalMinor: input.seats * input.unitMinor,
    currency: 'USD',
    status: 'quoted',
  };
}

/** Owner-managed lifecycle; never implies external payment, approval, or domain verification. */
export const transitions = {
  "quoted": [
    "accepted",
    "withdrawn"
  ]
};
