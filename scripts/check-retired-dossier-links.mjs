// Detect active references to the former locations of archived package dossiers.
import { posix } from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export function findRetiredDossierReferences(file, contents, retired) {
  const ids = new Set(retired.map((record) => record.id));
  const results = [];
  const historicalFile =
    /^(docs\/(?:evidence|legacy-v01)\/|platforms\/podium\/docs\/reference\/)/.test(file);
  for (const [index, line] of contents.split('\n').entries()) {
    // Match path-like tokens, including Markdown destinations, inline code and JSON strings.
    for (const token of line.matchAll(/[^\s"'`<>()\[\]{},;]+/g)) {
      let value = token[0]
        .replace(/[.!]+$/, '')
        .split('#')[0]
        .split('?')[0];
      if (!value.includes('packages/') && !value.includes('retired-package-dossiers')) continue;
      let historical = historicalFile;
      const url =
        value.match(
          /^https:\/\/github\.com\/snrakshith\/saplings\/(?:blob|tree)\/(.+?)\/(docs\/(?:features\/packages\/.*|evidence\/retired-package-dossiers(?:\/.*)?))$/,
        ) ??
        value.match(
          /^https:\/\/raw\.githubusercontent\.com\/snrakshith\/saplings\/(.+?)\/(docs\/(?:features\/packages\/.*|evidence\/retired-package-dossiers(?:\/.*)?))$/,
        );
      if (url) {
        historical ||= /^[a-f0-9]{40}$/i.test(url[1]);
        value = url[2];
      } else if (/^https?:\/\//.test(value)) continue;
      const normalized = value.startsWith('docs/')
        ? posix.normalize(value)
        : value.startsWith('/docs/')
          ? posix.normalize(value.slice(1))
          : posix.normalize(posix.join(posix.dirname(file), value));
      const match = normalized.match(/^docs\/features\/packages\/([^/]+)(?:\/|$)/);
      const removedArchive = /^docs\/evidence\/retired-package-dossiers(?:\/|$)/.test(normalized);
      if ((match && ids.has(match[1])) || removedArchive)
        results.push({
          file,
          line: index + 1,
          path: normalized,
          historical: removedArchive ? Boolean(url && /^[a-f0-9]{40}$/i.test(url[1])) : historical,
        });
    }
  }
  return results;
}

export function verifyRetiredDossierReferences() {
  const history = readFileSync('docs/architecture/PACKAGE_MIGRATION_HISTORY.md', 'utf8');
  const retired = [...history.matchAll(/^- Retired ID: `([a-z0-9._-]+)`$/gm)].map((match) => ({
    id: match[1],
  }));
  if (retired.length !== 28 || new Set(retired.map((record) => record.id)).size !== retired.length)
    throw Error('Invalid retired package identity inventory');
  if (existsSync(['docs', 'evidence', 'retired-package-dossiers'].join('/')))
    throw Error('Duplicate historical archive must remain removed');
  const pattern = [...retired.map((record) => record.id), 'retired-package-dossiers']
    .map((id) => id.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g, '\\$&'))
    .join('|');
  let candidates;
  try {
    candidates = execFileSync('git', ['grep', '-I', '-l', '-z', '-E', pattern, '--'], {
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
    });
  } catch (error) {
    if (error.status !== 1) throw error;
    candidates = '';
  }
  const paths = candidates.split('\0').filter(Boolean);
  const matches = paths.flatMap((file) =>
    findRetiredDossierReferences(file, readFileSync(file, 'utf8'), retired),
  );
  const active = matches.filter((match) => !match.historical);
  for (const match of active) console.error(match.file + ':' + match.line + ': ' + match.path);
  console.log(
    JSON.stringify(
      {
        scannedCandidateFiles: paths.length,
        activeReferences: active.length,
        historicalReferences: matches.length - active.length,
      },
      null,
      2,
    ),
  );
  if (active.length)
    throw Error(
      'Retired dossier references must point to current documentation or the pinned historical record',
    );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  verifyRetiredDossierReferences();
