import { readdir, readFile } from 'node:fs/promises';

const directory = '.github/workflows';
const files = (await readdir(directory)).filter((file) => /\.ya?ml$/.test(file));
if (files.length === 0) throw new Error('No workflow files found');
const errors = [];
for (const file of files) {
  const lines = (await readFile(`${directory}/${file}`, 'utf8')).split('\n');
  for (const [index, line] of lines.entries()) {
    const uses = line.match(/^\s*-?\s*uses:\s*([^\s#]+)/)?.[1];
    if (uses && !uses.startsWith('./') && !/^.+@[0-9a-f]{40}$/.test(uses))
      errors.push(`${file}:${index + 1}: action must use a full commit SHA: ${uses}`);
    if (/pnpm install/.test(line) && /--no-frozen-lockfile/.test(line))
      errors.push(`${file}:${index + 1}: unlocked install is not permitted`);
  }
}
if (errors.length) throw new Error(errors.join('\n'));
console.log(`Verified pinned actions and frozen-install policy in ${files.length} workflows`);
