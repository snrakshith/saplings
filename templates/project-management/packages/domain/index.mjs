import { validate } from './validate.mjs';

export const title = "Project creation with estimate and priority";
export const fields = [
  {
    "key": "name",
    "label": "Project name",
    "type": "text",
    "sample": "Release"
  },
  {
    "key": "estimateHours",
    "label": "Estimated hours",
    "type": "integer",
    "sample": 16
  },
  {
    "key": "priority",
    "label": "Priority",
    "type": "text",
    "sample": "high"
  }
];
export const sample = {
  "name": "Release",
  "estimateHours": 16,
  "priority": "high"
};
export const metered = false;

export function prepare(value) {
  const input = validate(fields, value);
  if (!['low', 'normal', 'high'].includes(input.priority)) throw Error('Invalid priority');
  return { ...input, status: 'planned' };
}
