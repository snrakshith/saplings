import { validate } from './validate.mjs';

export const title = 'Governance retention request intake';
export const fields = [
  {
    key: 'resource',
    label: 'Resource',
    type: 'text',
    sample: 'customer-records',
  },
  {
    key: 'retentionDays',
    label: 'Retention days',
    type: 'integer',
    sample: 90,
  },
  {
    key: 'reason',
    label: 'Reason',
    type: 'text',
    sample: 'Policy review',
  },
];
export const sample = {
  resource: 'customer-records',
  retentionDays: 90,
  reason: 'Policy review',
};
export const metered = false;

export function prepare(value) {
  const input = validate(fields, value);
  if (input.retentionDays < 1 || input.retentionDays > 3650) throw Error('Invalid retention');
  return { ...input, status: 'pending-review', applied: false };
}

/** Owner-managed lifecycle; never implies external payment, approval, or domain verification. */
export const transitions = {
  'pending-review': ['withdrawn'],
};

/** Review changes decision state only; no external execution or financial approval. */
export const reviewTransitions = {
  'pending-review': ['approved', 'rejected'],
};
