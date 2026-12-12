import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { pathToFileURL } from 'node:url';

const names = ['CI_WORKFLOW_POLICY.md', 'verification-results.txt'];
const retired = new Set(names.map((name) => 'docs/' + name));

export function classifyRootReferences(file, content) {
  const found = [];
  for (const [index, line] of content.split('\n').entries()) {
    if (!names.some((name) => line.includes(name))) continue;
    const destinations = new Set(
      [
        ...line.matchAll(/\]\(\s*<?([^\s)>]+)>?/g),
        ...line.matchAll(/^\s{0,3}\[[^\]]+\]:\s*<?([^\s>]+)/g),
        ...line.matchAll(/\b(?:href|src)\s*=\s*["']([^"']+)["']/gi),
      ].map((match) => match[1]),
    );
    for (const token of line.matchAll(/[^\s"'\x60<>()\[\]{},;]+/g)) {
      const raw = token[0].replace(/[.!:]+$/, '');
      const value = raw.split('#')[0].split('?')[0];
      if (!names.some((name) => value.endsWith(name))) continue;
      const remote =
        value.match(
          /^https:\/\/github\.com\/snrakshith\/saplings\/(?:blob|tree)\/(.+?)\/(docs\/[^/]+)$/,
        ) ??
        value.match(
          /^https:\/\/raw\.githubusercontent\.com\/snrakshith\/saplings\/(.+?)\/(docs\/[^/]+)$/,
        );
      if (/^https?:\/\//.test(value) && !remote) continue;
      const explicit =
        remote || value.includes('/') || destinations.has(raw) || destinations.has(token[0]);
      const path = remote
        ? remote[2]
        : value.startsWith('docs/')
          ? posix.normalize(value)
          : value.startsWith('/docs/')
            ? posix.normalize(value.slice(1))
            : posix.normalize(posix.join(posix.dirname(file), value));
      if (!retired.has(path) && !(names.includes(value) && !explicit)) continue;
      const pinned = remote && /^[a-f0-9]{40}$/i.test(remote[1]);
      const kind = pinned ? 'pinned-history' : explicit ? 'active-path' : 'plain-mention';
      found.push({ file, line: index + 1, value, kind });
    }
  }
  return found;
}

export function verifyRetiredRootReferences() {
  let raw;
  try {
    raw = execFileSync(
      'git',
      ['grep', '-I', '-l', '-z', '-F', '-e', names[0], '-e', names[1], '--', '.'],
      {
        encoding: 'utf8',
        maxBuffer: 32 * 1024 * 1024,
      },
    );
  } catch (error) {
    if (error.status !== 1) throw error;
    raw = '';
  }
  const files = raw.split('\0').filter(Boolean);
  const matches = files.flatMap((file) => classifyRootReferences(file, readFileSync(file, 'utf8')));
  for (const match of matches) console.log(JSON.stringify(match));
  const active = matches.filter((match) => match.kind === 'active-path');
  // Print all raw grep hits as evidence for reviewing non-link and dynamic references.
  for (const file of files) {
    for (const [index, line] of readFileSync(file, 'utf8').split('\n').entries()) {
      if (names.some((name) => line.includes(name)))
        console.log(JSON.stringify({ file, line: index + 1, raw: line }));
    }
  }
  console.log(
    JSON.stringify({
      candidateFiles: files.length,
      activePaths: active.length,
      pinnedHistory: matches.filter((match) => match.kind === 'pinned-history').length,
      plainMentions: matches.filter((match) => match.kind === 'plain-mention').length,
    }),
  );
  if (active.length) throw Error('Active references to retired root records must be repaired');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  verifyRetiredRootReferences();
