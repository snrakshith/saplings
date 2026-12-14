import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { InputError, object } from './input.ts';
import type { ArtifactManifest, WebsitePlan } from '../../../../shared/podium/delivery/index.ts';

const hex = /^[a-f0-9]{64}$/;
const name = /^[A-Z_][A-Z0-9_]{0,63}$/;
const repository = /^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/[a-zA-Z0-9_.-]{1,100}$/;
export const sha256 = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');

export function relativePath(value: unknown, root = false): string {
  if (root && value === '.') return '.';
  if (typeof value !== 'string' || value.length > 240 ||
      !value.split('/').every((part) => /^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,100}$/.test(part)))
    throw new InputError('Invalid relative path.');
  return value;
}

function bindings(value: unknown, secret: boolean) {
  const input = object(value ?? {});
  if (Object.keys(input).length > 32) throw new InputError('Too many bindings.');
  const result: Record<string, string> = Object.create(null);
  for (const key of Object.keys(input).sort()) {
    const val = input[key];
    if (!name.test(key) || typeof val !== 'string' || val.length > 1024 ||
        /[\x00-\x1f\x7f]/.test(val) ||
        (secret && !/^secret:[a-zA-Z0-9][a-zA-Z0-9/_.-]{0,200}$/.test(val)) ||
        (!secret && /(?:SECRET|PASSWORD|TOKEN|PRIVATE_KEY|API_KEY)/.test(key)))
      throw new InputError('Invalid configuration binding. Use secret references for credentials.');
    result[key] = val;
  }
  return result;
}
export function websitePlan(value: unknown): WebsitePlan {
  const v = object(value);
  if (Object.keys(v).some(k => !['repository','commit','framework','root','output','preview','variables','secrets'].includes(k)) ||
      typeof v.repository !== 'string' || !repository.test(v.repository) ||
      v.repository.split('/').some(part => part === '.' || part === '..') ||
      typeof v.commit !== 'string' || !/^[a-f0-9]{40}$/.test(v.commit) ||
      (v.framework !== 'static' && v.framework !== 'vite' && v.framework !== 'astro'))
    throw new InputError('Provide an owner/repository, immutable commit SHA and supported static framework.');
  const preview = v.preview ?? null;
  if (preview !== null && (typeof preview !== 'string' || !/^pr-[1-9][0-9]{0,9}$/.test(preview)))
    throw new InputError('Preview must be a pull request identifier.');
  const variables = bindings(v.variables, false), secrets = bindings(v.secrets, true);
  if (Object.keys(secrets).length) throw new InputError('Static websites cannot receive secrets. Use a backend service for private configuration.');
  const prefix=v.framework==='vite'?'VITE_PUBLIC_':v.framework==='astro'?'PUBLIC_':null;
  if(Object.keys(variables).some(key=>!prefix||!key.startsWith(prefix)||key.length<=prefix.length))throw new InputError('Only explicitly public framework variables are supported.');
  return { repository: v.repository.toLowerCase(), commit: v.commit, framework: v.framework,
    root: relativePath(v.root ?? '.', true), output: relativePath(v.output ?? (v.framework === 'static' ? '.' : 'dist'), v.framework === 'static'),
    preview, variables, secrets };
}
export function detectStaticFramework(packageJson: unknown): WebsitePlan['framework'] {
  const pkg = object(packageJson);
  const dependencies = {...object(pkg.dependencies ?? {}), ...object(pkg.devDependencies ?? {})};
  if ('next' in dependencies) throw new InputError('SSR is not a static build target.');
  return 'astro' in dependencies ? 'astro' : 'vite' in dependencies ? 'vite' : 'static';
}
export function artifactManifest(value: unknown): ArtifactManifest {
  if (!Array.isArray(value) || !value.length || value.length > 10000) throw new InputError('Invalid artifact manifest.');
  let total = 0;
  const files = value.map(raw => {
    const entry = object(raw);
    const path = relativePath(entry.path);
    if (typeof entry.bytes !== 'number' || !Number.isSafeInteger(entry.bytes) || entry.bytes < 0 ||
        typeof entry.sha256 !== 'string' || !hex.test(entry.sha256))
      throw new InputError('Invalid artifact entry.');
    total += entry.bytes;
    return { path, bytes: entry.bytes, sha256: entry.sha256 };
  }).sort((a,b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  if (total > 512 * 1024 * 1024 || !files.some(f => f.path === 'index.html') ||
      new Set(files.map(f => f.path.toLowerCase())).size !== files.length)
    throw new InputError('Artifact must contain index.html and unique bounded paths.');
  return { files, digest: sha256(JSON.stringify(files)) };
}
export function verifyGithubSignature(body: Uint8Array, signature: string, secret: string) {
  if (secret.length < 32 || body.byteLength > 1024 * 1024 || !/^sha256=[a-f0-9]{64}$/.test(signature)) return false;
  const expected = createHmac('sha256', secret).update(body).digest();
  return timingSafeEqual(expected, Buffer.from(signature.slice(7), 'hex'));
}
export function previewHostname(scopeKey: string, preview: string, suffix: string) {
  if (!/^pr-[1-9][0-9]{0,9}$/.test(preview) || !validDomain(suffix)) throw new InputError('Invalid preview domain.');
  return preview + '-' + sha256(scopeKey).slice(0, 24) + '.' + suffix;
}
export function validDomain(value: string) {
  return value.length <= 253 && value.includes('.') &&
    value.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) &&
    /[a-z]/.test(value.split('.').at(-1) ?? '');
}
export function domainChallenge(domain: string, token: string) {
  if (!validDomain(domain) || !/^[a-f0-9]{64}$/.test(token)) throw new InputError('Invalid domain proof.');
  return { name: '_saplings-verification.' + domain, value: 'saplings=' + token };
}
