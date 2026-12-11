import { validate } from './validate.mjs';

export const title = 'Internal request and approval threshold';
export const fields = [
  {
    key: 'request',
    label: 'Request',
    type: 'text',
    sample: 'New equipment',
  },
  {
    key: 'amountMinor',
    label: 'Estimated cost (minor units)',
    type: 'integer',
    sample: 200000,
  },
];
export const sample = {
  request: 'New equipment',
  amountMinor: 200000,
};
export const metered = false;

export function prepare(value) {
  const input = validate(fields, value);
  return { ...input, requiresApproval: input.amountMinor >= 100000, status: 'submitted' };
}

/** Owner-managed lifecycle; never implies external payment, approval, or domain verification. */
export const transitions = {
  submitted: ['withdrawn'],
};

/** Review changes decision state only; no external execution or financial approval. */
export const reviewTransitions = {
  submitted: ['approved', 'rejected'],
};
