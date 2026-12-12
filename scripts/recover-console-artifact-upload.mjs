import { createHash } from 'node:crypto';
import { lstat, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const paths = [
  'coverage/coverage-summary.json',
  'scan.sarif',
  'quality-results/evidence/checks/report.json',
];
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const retryable = (error) =>
  [408, 429, 500, 502, 503, 504].includes(Number(error?.statusCode ?? error?.status)) ||
  ['ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN', 'ECONNREFUSED'].includes(error?.code);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Upload immutable, attempt-scoped recovery evidence through the runner artifact service.
 * A successful upload is not a successful gate; ambiguous existing artifacts require reconciliation.
 */
export async function recoverArtifactUpload({
  root,
  commit,
  runId,
  attempt,
  gateExitCode,
  client,
  delay = sleep,
}) {
  if (
    typeof commit !== 'string' ||
    !/^[a-f0-9]{40}$/.test(commit) ||
    typeof runId !== 'string' ||
    !/^[1-9]\d{0,19}$/.test(runId) ||
    typeof attempt !== 'string' ||
    !/^[1-9]\d{0,7}$/.test(attempt) ||
    !Number.isInteger(gateExitCode) ||
    gateExitCode < 0 ||
    gateExitCode > 255 ||
    typeof client?.uploadArtifact !== 'function' ||
    typeof client?.listArtifacts !== 'function'
  )
    throw Error('Invalid recovery identity or artifact client.');
  const name = 'console-evidence-recovery-' + runId + '-' + attempt + '-' + commit.slice(0, 12);
  const base = await realpath(root),
    stage = await mkdtemp(join(tmpdir(), 'saplings-evidence-recovery-'));
  let attempts = 0;
  const finish = (uploadStatus, extra = {}) => ({
    schema: 'saplings-ci-artifact-recovery-v1',
    name,
    commit,
    runId,
    attempt,
    gateExitCode,
    uploadStatus,
    attempts,
    exitCode:
      gateExitCode || (uploadStatus === 'uploaded' && extra.missingArtifacts?.length === 0 ? 0 : 1),
    ...extra,
  });
  try {
    const artifacts = [],
      files = [];
    for (const path of paths) {
      const source = resolve(base, path);
      let info;
      try {
        info = await lstat(source);
      } catch (error) {
        if (error.code === 'ENOENT') {
          artifacts.push({ path, status: 'missing' });
          continue;
        }
        throw error;
      }
      const actual = await realpath(source);
      if (
        info.isSymbolicLink() ||
        !info.isFile() ||
        !actual.startsWith(base + sep) ||
        info.size > 32 * 1024 * 1024
      )
        throw Error('Unsafe or oversized recovery artifact.');
      const bytes = await readFile(actual);
      if (bytes.length > 32 * 1024 * 1024) throw Error('Oversized recovery artifact.');
      const target = join(stage, path);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, bytes, { mode: 0o600, flag: 'wx' });
      artifacts.push({ path, status: 'present', bytes: bytes.length, sha256: digest(bytes) });
      files.push(target);
    }
    const manifest = {
      schema: 'saplings-ci-artifact-recovery-v1',
      commit,
      runId,
      attempt,
      gateExitCode,
      artifacts,
    };
    const manifestFile = join(stage, 'recovery-manifest.json'),
      manifestBytes = Buffer.from(JSON.stringify(manifest, null, 2) + '\n');
    await writeFile(manifestFile, manifestBytes, { mode: 0o600, flag: 'wx' });
    files.push(manifestFile);
    async function existing() {
      const result = await client.listArtifacts({ latest: false });
      if (!Array.isArray(result?.artifacts) || result.artifacts.length > 1000)
        throw Error('Artifact inventory unavailable.');
      return result.artifacts.some((item) => item?.name === name);
    }
    async function intact() {
      if (digest(await readFile(manifestFile)) !== digest(manifestBytes)) return false;
      for (const item of artifacts)
        if (
          item.status === 'present' &&
          digest(await readFile(join(stage, item.path))) !== item.sha256
        )
          return false;
      return true;
    }
    for (let i = 0; i < 3; i++) {
      try {
        if (await existing())
          return finish('unknown', {
            reason: 'Attempt artifact exists; verify archive digest independently.',
            manifestDigest: digest(manifestBytes),
          });
      } catch {
        return finish('unknown', {
          reason: 'Cannot reconcile attempt artifact inventory.',
          manifestDigest: digest(manifestBytes),
        });
      }
      if (!(await intact()))
        return finish('failed', { reason: 'Recovery staging integrity changed.' });
      attempts++;
      try {
        const result = await client.uploadArtifact(name, files, stage, { retentionDays: 7 });
        if (!Number.isSafeInteger(result?.id) || result.id <= 0)
          return finish('unknown', {
            reason: 'Upload receipt missing artifact ID.',
            manifestDigest: digest(manifestBytes),
          });
        return finish('uploaded', {
          artifactId: result.id,
          manifestDigest: digest(manifestBytes),
          missingArtifacts: artifacts.filter((x) => x.status === 'missing').map((x) => x.path),
        });
      } catch (error) {
        if (!retryable(error) || i === 2) {
          try {
            if (await existing())
              return finish('unknown', {
                reason: 'Ambiguous upload; reconcile existing artifact.',
                manifestDigest: digest(manifestBytes),
              });
          } catch {
            return finish('unknown', {
              reason: 'Upload outcome and inventory unavailable.',
              manifestDigest: digest(manifestBytes),
            });
          }
          return finish('failed', {
            reason: 'Upload failed; original gate preserved.',
            manifestDigest: digest(manifestBytes),
          });
        }
        await delay(250 * 2 ** i);
      }
    }
    return finish('failed', { reason: 'Recovery exhausted.' });
  } catch {
    return finish('failed', { reason: 'Recovery artifact preparation failed.' });
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const gate = process.env.SAPLINGS_GATE_EXIT_CODE;
  if (!gate || !/^(?:0|[1-9]\d{0,2})$/.test(gate) || Number(gate) > 255)
    throw Error('Provide the original gate process exit code.');
  try {
    const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    if (commit !== process.env.GITHUB_SHA)
      throw Error('Runner checkout differs from current head.');
    const { DefaultArtifactClient } = await import('@actions/artifact');
    const result = await recoverArtifactUpload({
      root: process.cwd(),
      commit,
      runId: process.env.GITHUB_RUN_ID,
      attempt: process.env.GITHUB_RUN_ATTEMPT,
      gateExitCode: Number(gate),
      client: new DefaultArtifactClient(),
    });
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = result.exitCode;
  } catch {
    console.error('Artifact recovery unavailable; original gate preserved.');
    process.exitCode = Number(gate) || 1;
  }
}
