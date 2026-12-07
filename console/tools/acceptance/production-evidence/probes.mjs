// Explicit, read-only collection. No deployment, mutation, scanner, failover or load action.
import { createHash } from 'node:crypto';
import { open } from 'node:fs/promises';
import { constants } from 'node:fs';
import { connect, checkServerIdentity } from 'node:tls';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const fail = () => {
  throw Error('Provider observation unavailable or mismatched');
};
const shaPattern = /^sha256:[a-f0-9]{64}$/;
async function jsonResponse(response) {
  if (
    !response.ok ||
    !response.body ||
    !response.headers.get('content-type')?.includes('application/json')
  ) {
    await response.body?.cancel();
    fail();
  }
  const reader = response.body.getReader();
  let size = 0;
  const chunks = [];
  try {
    for (;;) {
      const r = await reader.read();
      if (r.done) break;
      size += r.value.length;
      if (size > 1024 * 1024) {
        await reader.cancel();
        fail();
      }
      chunks.push(r.value);
    }
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
/** Read the exact artifact and immutable commit from the authenticated GitHub API, not workflow logs. */
export async function githubArtifact(
  { repository, commit, artifactId, digest, token },
  send = fetch,
) {
  if (
    typeof repository !== 'string' ||
    !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository) ||
    repository.split('/').some((p) => p === '.' || p === '..') ||
    typeof commit !== 'string' ||
    !/^[a-f0-9]{40}$/.test(commit) ||
    typeof artifactId !== 'string' ||
    !/^[1-9][0-9]{0,15}$/.test(artifactId) ||
    !Number.isSafeInteger(Number(artifactId)) ||
    typeof digest !== 'string' ||
    !shaPattern.test(digest) ||
    typeof token !== 'string' ||
    !/^\S{16,8192}$/.test(token)
  )
    fail();
  const root = 'https://api.github.com/repos/' + repository;
  const get = (path) =>
    send(root + path, {
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: {
        authorization: 'Bearer ' + token,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
      },
    }).then(jsonResponse);
  const repo = await get(''),
    source = await get('/commits/' + commit),
    artifact = await get('/actions/artifacts/' + artifactId);
  if (
    repo.full_name !== repository ||
    !Number.isSafeInteger(repo.id) ||
    source.sha !== commit ||
    String(artifact.id) !== artifactId ||
    artifact.expired !== false ||
    artifact.digest !== digest ||
    artifact.workflow_run?.head_sha !== commit ||
    artifact.workflow_run?.repository_id !== repo.id ||
    artifact.workflow_run?.head_repository_id !== repo.id
  )
    fail();
  return { repository, commit, digest, artifactId };
}
export async function localArtifact(file) {
  const h = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = await h.stat();
    if (!info.isFile() || info.size < 1 || info.size > 256 * 1024 * 1024) fail();
    const sha = createHash('sha256');
    let bytes = 0;
    for await (const chunk of h.createReadStream({ autoClose: false })) {
      bytes += chunk.length;
      if (bytes > 256 * 1024 * 1024) fail();
      sha.update(chunk);
    }
    if (bytes !== info.size) fail();
    return { digest: 'sha256:' + sha.digest('hex'), bytes };
  } finally {
    await h.close();
  }
}
/** Publicly trusted TLS certificate and hostname check; no insecure trust override. */
export async function tlsObservation(hostname) {
  if (
    typeof hostname !== 'string' ||
    hostname.length > 253 ||
    !hostname.includes('.') ||
    !hostname.split('.').every((s) => /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(s))
  )
    fail();
  return new Promise((resolve, reject) => {
    const socket = connect({
      host: hostname,
      port: 443,
      servername: hostname,
      rejectUnauthorized: true,
      minVersion: 'TLSv1.2',
      checkServerIdentity,
    });
    const timer = setTimeout(() => socket.destroy(Error('TLS timeout')), 5000);
    socket.once('error', () => {
      clearTimeout(timer);
      reject(Error('TLS observation unavailable'));
    });
    socket.once('secureConnect', () => {
      try {
        const certificate = socket.getPeerCertificate(),
          protocol = socket.getProtocol();
        if (
          !socket.authorized ||
          !certificate?.valid_to ||
          checkServerIdentity(hostname, certificate) ||
          !['TLSv1.2', 'TLSv1.3'].includes(protocol)
        )
          fail();
        const certificateDays = Math.floor(
          (Date.parse(certificate.valid_to) - Date.now()) / 86400000,
        );
        if (!Number.isSafeInteger(certificateDays) || certificateDays < 0) fail();
        resolve({
          hostname,
          certificateTrusted: true,
          hostnameVerified: true,
          protocol,
          certificateDays,
        });
      } catch {
        reject(Error('TLS observation unavailable'));
      } finally {
        clearTimeout(timer);
        socket.destroy();
      }
    });
  });
}
async function main() {
  const [command, ...args] = process.argv.slice(2);
  let result;
  if (command === 'github' && args.length === 4)
    result = await githubArtifact({
      repository: args[0],
      commit: args[1],
      artifactId: args[2],
      digest: args[3],
      token: process.env.SAPLINGS_ACCEPTANCE_GITHUB_TOKEN,
    });
  else if (command === 'artifact' && args.length === 1) result = await localArtifact(args[0]);
  else if (command === 'tls' && args.length === 1) result = await tlsObservation(args[0]);
  else fail();
  // These are observations only; they do not contain a live signature or reviewer approval.
  console.log(JSON.stringify(result, null, 2));
}
if (
  process.argv[1] &&
  (import.meta.url === pathToFileURL(resolve(process.argv[1])).href ||
    new URL('../../../ops/production-evidence/probes.mjs', import.meta.url).href ===
      pathToFileURL(resolve(process.argv[1])).href)
)
  main().catch(() => {
    console.error('Read-only acceptance probe failed. Check protected operator configuration.');
    process.exitCode = 1;
  });
