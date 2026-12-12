import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { pathToFileURL } from 'node:url';

const retired = ['docs', 'evidence'].join('/');
export function activeReferences(file, content) {
  const found = [];
  for (const [index, line] of content.split('\n').entries()) {
    for (const token of line.matchAll(/[^\s"'\x60<>()\[\]{},;]+/g)) {
      const value = token[0]
        .replace(/[.!:]+$/, '')
        .split('#')[0]
        .split('?')[0];
      // Ordinary prose (e.g. the word evidence) is not a filesystem reference.
      if (!value.includes('/')) continue;
      const remote = value.match(
        /^https:\/\/(?:github\.com\/snrakshith\/saplings\/(?:blob|tree)|raw\.githubusercontent\.com\/snrakshith\/saplings)\/(.+?)\/(docs\/evidence(?:\/.*)?)$/,
      );
      if (remote && /^[a-f0-9]{40}$/i.test(remote[1])) continue;
      if (!remote && /^https?:\/\//.test(value)) continue;
      const path = remote
        ? remote[2]
        : value.startsWith('docs/')
          ? posix.normalize(value)
          : value.startsWith('/docs/')
            ? posix.normalize(value.slice(1))
            : posix.normalize(posix.join(posix.dirname(file), value));
      if (path === retired || path.startsWith(retired + '/')) {
        found.push({ file, line: index + 1, path });
      }
    }
  }
  return found;
}

export function verifyRetiredEvidence() {
  if (existsSync(retired)) throw Error('Retired evidence directory exists');
  let paths;
  try {
    paths = execFileSync('git', ['grep', '-I', '-l', '-z', '-F', 'evidence', '--'], {
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
    });
  } catch (error) {
    if (error.status !== 1) throw error;
    paths = '';
  }
  const matches = paths
    .split('\0')
    .filter(Boolean)
    .filter((file) => file !== 'scripts/check-retired-evidence.mjs')
    .flatMap((file) => activeReferences(file, readFileSync(file, 'utf8')));
  for (const match of matches) console.error(JSON.stringify(match));
  if (matches.length) throw Error('Active references to retired evidence remain');
  console.log('Retired evidence directory absent; tracked path references verified.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  verifyRetiredEvidence();
