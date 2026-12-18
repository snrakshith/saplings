import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { publicPackageManifests } from './check-npm-release-scope.mjs';

const registry = 'https://registry.npmjs.org';

export async function verifyVersion({ name, version }, fetchVersion = fetch) {
  const url = `${registry}/${encodeURIComponent(name)}/${encodeURIComponent(version)}`;
  // Anonymous public metadata, never an authenticated npm configuration or local cache.
  const response = await fetchVersion(url, {
    headers: { 'cache-control': 'no-cache' },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`registry HTTP ${response.status}`);
  const manifest = await response.json();
  if (manifest.name !== name || manifest.version !== version || !manifest.dist?.tarball)
    throw new Error('registry metadata does not match the exact published version');
}

export async function verifyPublicVersions(
  packages,
  { verify = verifyVersion, wait = delay, attempts = 10, interval = 30000, log = console.log } = {},
) {
  let pending = packages;
  const failures = new Map();
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const results = await Promise.all(
      pending.map(async (manifest) => {
        const label = `${manifest.name}@${manifest.version}`;
        try {
          await verify(manifest);
          failures.delete(label);
          log(`Verified public registry version: ${label}`);
          return null;
        } catch (error) {
          failures.set(label, error.message);
          return manifest;
        }
      }),
    );
    pending = results.filter(Boolean);
    if (!pending.length) return;
    if (attempt < attempts) {
      log(
        `Registry verification attempt ${attempt}/${attempts}: ${pending.length} versions pending; retrying`,
      );
      await wait(interval);
    }
  }
  throw new Error(
    `Public npm registry verification failed:\n${[...failures].map(([label, reason]) => `${label}: ${reason}`).join('\n')}`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const packages = [...publicPackageManifests().values()].map(({ manifest }) => manifest);
  await verifyPublicVersions(packages);
}
