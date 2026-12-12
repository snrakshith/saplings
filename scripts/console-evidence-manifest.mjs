import { createHash } from 'node:crypto';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const artifacts = [
  'coverage/coverage-summary.json',
  'scan.sarif',
  'quality-results/evidence/checks/report.json',
];
export function buildEvidenceManifest(root, commit, runId, attempt) {
  if (!/^[a-f0-9]{40}$/.test(commit) || !/^\d{1,24}$/.test(runId) || !/^\d{1,8}$/.test(attempt))
    throw Error('Invalid CI evidence identity');
  return {
    schema: 'saplings-ci-evidence-v1',
    commit,
    runId,
    attempt,
    artifacts: artifacts.map((path) => {
      try {
        const bytes = readFileSync(join(root, path));
        return {
          path,
          bytes: bytes.length,
          sha256: createHash('sha256').update(bytes).digest('hex'),
          status: 'present',
        };
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        return { path, status: 'missing' };
      }
    }),
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const result = buildEvidenceManifest(
    process.cwd(),
    commit,
    process.env.GITHUB_RUN_ID ?? '0',
    process.env.GITHUB_RUN_ATTEMPT ?? '0',
  );
  mkdirSync('quality-results', { recursive: true });
  writeFileSync(
    'quality-results/console-evidence-manifest.json',
    JSON.stringify(result, null, 2) + '\n',
  );
}
