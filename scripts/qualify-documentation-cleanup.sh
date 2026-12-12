#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")/.."
if [[ -n "$(git status --porcelain --untracked-files=normal)" ]]; then
  echo 'Qualification requires a clean checkout.' >&2
  exit 1
fi
echo "Qualifying $(git rev-parse HEAD)"
node --test scripts/documentation-cleanup-links.test.mjs
qualify_website_references() {
  echo 'Gate 3: website synchronization'
  pnpm run docs:site:sync
  echo 'Gate 4: website consistency'
  pnpm run docs:site:check
  echo 'Gate 5: tracked root-record reference audit'
  node scripts/check-retired-root-doc-links.mjs
}
qualify_dossiers() {
  echo 'Gate 1: canonical AST regeneration'
  pnpm run docs:features
  node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const path = 'docs/features/manifest.json';
const baseline = JSON.parse(execFileSync('git', ['show', 'HEAD:' + path], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }));
const after = JSON.parse(readFileSync(path, 'utf8'));
const current = new Map(after.features.map((record) => [record.directory, record]));
for (const record of baseline.features) {
  const next = current.get(record.directory);
  assert.ok(next && next.id === record.id, 'Lost stable dossier: ' + record.id);
  assert.ok(next.acceptance.includes(record.acceptance), 'Lost acceptance: ' + record.id);
}
console.log('Preserved all ' + baseline.features.length + ' dossier identities and acceptance requirements.');
JS
  echo 'Gate 2: documentation verification'
  pnpm run docs:verify
}
qualify_archive() {
  echo 'Gate 6: archived document integrity and tracked archive reference audit'
  node scripts/verify-retired-dossier-integrity.mjs
  node scripts/check-retired-dossier-links.mjs
  git diff --exit-code -- docs/evidence/retired-package-dossiers
}
case "${1:-}" in
  --dossiers-archive-only)
    qualify_dossiers
    qualify_archive
    if [[ -n "$(git status --porcelain --untracked-files=all)" ]]; then
      git status --short --untracked-files=all
      git diff --stat
      echo 'Regenerated artifacts require review and commit.' >&2
      exit 1
    fi
    echo 'Gates 1, 2 and 6 passed on the exact checkout.'
    exit 0
    ;;
  --website-references-only)
    qualify_website_references
    if [[ -n "$(git status --porcelain --untracked-files=all)" ]]; then
      git status --short --untracked-files=all
      git diff --stat
      echo 'Website synchronization produced changes; review and commit before qualification.' >&2
      exit 1
    fi
    echo 'Gates 3–5 passed on the exact checkout; review the raw reference report.'
    exit 0
    ;;
  '') ;;
  *) echo 'Usage: bash scripts/qualify-documentation-cleanup.sh [--website-references-only|--dossiers-archive-only]' >&2; exit 2 ;;
esac
qualify_dossiers
qualify_website_references
qualify_archive
git status --short --untracked-files=all
if [[ -n "$(git status --porcelain --untracked-files=all)" ]]; then
  git diff --stat
  echo 'Generated changes require review and commit, then rerun qualification.' >&2
  exit 1
fi
echo 'Gates 1–6 passed on the exact checkout; gate 7 uses scripts/build-docs-pages.sh.'
