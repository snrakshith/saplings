import { validate } from './validate.mjs';

export const title = 'Native Android/iOS task capture';
export const fields = [
  {
    key: 'task',
    label: 'Task',
    type: 'text',
    sample: 'Send update',
  },
  {
    key: 'minutes',
    label: 'Estimated minutes',
    type: 'integer',
    sample: 15,
  },
];
export const sample = {
  task: 'Send update',
  minutes: 15,
};
export const metered = false;
export const mobilePush = true;

export function prepare(value) {
  const input = validate(fields, value);
  if (input.minutes > 1440) throw Error('Invalid duration');
  return { ...input, status: 'open' };
}

/** Owner-managed lifecycle; never implies external payment, approval, or domain verification. */
export const transitions = {
  open: ['completed'],
};
