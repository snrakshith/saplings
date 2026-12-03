import { validate } from './validate.mjs';

export const title = 'Local extractive summary and output budget';
export const fields = [
  {
    key: 'prompt',
    label: 'Text to summarize',
    type: 'text',
    sample: 'A short sample text.',
  },
  {
    key: 'maxWords',
    label: 'Maximum output words',
    type: 'integer',
    sample: 3,
  },
];
export const sample = {
  prompt: 'A short sample text.',
  maxWords: 3,
};
export const metered = false;

export function prepare(value) {
  const input = validate(fields, value);
  if (input.maxWords < 1 || input.maxWords > 100) throw Error('Invalid budget');
  const words = input.prompt.split(/\s+/);
  return {
    inputWords: words.length,
    output: words.slice(0, input.maxWords).join(' '),
    outputWords: Math.min(words.length, input.maxWords),
    mode: 'local-extractive-fixture',
  };
}

/** Owner-managed lifecycle; never implies external payment, approval, or domain verification. */
export const transitions = {};
