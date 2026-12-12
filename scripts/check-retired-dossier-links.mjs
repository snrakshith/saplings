// Detect active references to the former locations of archived package dossiers.
import { posix } from 'node:path';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export function findRetiredDossierReferences(file, contents, retired) {
  const ids = new Set(retired.map((record) => record.id));
  const results = [];
  const historicalFile = /^(docs\/(?:evidence|legacy-v01)\/|platforms\/podium\/docs\/reference\/)/.test(file);
  for (const [index, line] of contents.split('\n').entries()) {
    // Match path-like tokens, including Markdown destinations, inline code and JSON strings.
    for (const token of line.matchAll(/[^\s"'`<>()\[\]{},;]+/g)) {
      let value = token[0].replace(/[.!]+$/, '').split('#')[0].split('?')[0];
      if (!value.includes('packages/')) continue;
      let historical = historicalFile;
      const url = value.match(/^https:\/\/github\.com\/snrakshith\/saplings\/(?:blob|tree)\/(.+?)\/(docs\/features\/packages\/.*)$/) ?? value.match(/^https:\/\/raw\.githubusercontent\.com\/snrakshith\/saplings\/(.+?)\/(docs\/features\/packages\/.*)$/);
      if (url) {
        historical ||= /^[a-f0-9]{40}$/i.test(url[1]);
        value = url[2];
      } else if (/^https?:\/\//.test(value)) continue;
      const normalized = value.startsWith('docs/features/') ? posix.normalize(value) :
        value.startsWith('/docs/features/') ? posix.normalize(value.slice(1)) :
        posix.normalize(posix.join(posix.dirname(file), value));
      const match = normalized.match(/^docs\/features\/packages\/([^/]+)(?:\/|$)/);
      if (match && ids.has(match[1])) results.push({ file, line: index + 1, path: normalized, historical });
    }
  }
  return results;
}

export function verifyRetiredDossierReferences() {
  const retired = JSON.parse(readFileSync('docs/evidence/retired-package-dossiers/manifest.json', 'utf8')).records;
  const pattern = retired.map((record) => record.id.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g, '\\$&')).join('|');
  let candidates;
  try {
    candidates = execFileSync('git', ['grep', '-I', '-l', '-z', '-E', pattern, '--'], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  } catch (error) {
    if (error.status !== 1) throw error;
    candidates = '';
  }
  const paths = candidates.split('\0').filter(Boolean);
  const matches = paths.flatMap((file) => findRetiredDossierReferences(file, readFileSync(file, 'utf8'), retired));
  const active = matches.filter((match) => !match.historical);
  for (const match of active) console.error(match.file + ':' + match.line + ': ' + match.path);
  console.log(JSON.stringify({ scannedCandidateFiles: paths.length, activeReferences: active.length, historicalReferences: matches.length - active.length }, null, 2));
  if (active.length) throw Error('Retired dossier references must point to current documentation or the historical archive');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) verifyRetiredDossierReferences();
