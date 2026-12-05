import { readdir, readFile } from 'node:fs/promises';
import { checkWorkflowSource, checkWorkflowTriggers } from './workflow-policy.mjs';

const directory = '.github/workflows';
const files = (await readdir(directory)).filter((file) => /\.ya?ml$/.test(file));
if (files.length === 0) throw new Error('No workflow files found');
const errors = [];
for (const file of files) {
  const source = await readFile(`${directory}/${file}`, 'utf8');
  errors.push(...checkWorkflowSource(source, file), ...checkWorkflowTriggers(source, file));
}
if (errors.length) throw new Error(errors.join('\n'));
console.log(`Verified pinned actions and frozen-install policy in ${files.length} workflows`);
