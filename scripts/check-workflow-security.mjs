import { readdir, readFile } from 'node:fs/promises';
import { checkWorkflowSource } from './workflow-policy.mjs';

const directory = '.github/workflows';
const files = (await readdir(directory)).filter((file) => /\.ya?ml$/.test(file));
if (files.length === 0) throw new Error('No workflow files found');
const errors = [];
for (const file of files)
  errors.push(...checkWorkflowSource(await readFile(`${directory}/${file}`, 'utf8'), file));
if (errors.length) throw new Error(errors.join('\n'));
console.log(`Verified pinned actions and frozen-install policy in ${files.length} workflows`);
