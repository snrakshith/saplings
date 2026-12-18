import { readFileSync, writeFileSync } from 'node:fs';
import { packageSnapshot } from '../../sap/server/modules/podium/templates/generator/package-snapshot.ts';

// SAP is a standalone application: preserve its curated catalog without requiring
// the monorepo to exist at runtime. Refresh it during every version commit.
const snapshotPath = new URL(
  '../../sap/server/modules/podium/templates/generator/package-snapshot.ts',
  import.meta.url,
);
const snapshot = packageSnapshot.map(({ name }) => {
  const directory = name.replace(/^@saplings\//, '');
  if (!/^@saplings\/[a-z0-9-]+$/.test(name)) throw new Error(`Invalid SAP package: ${name}`);
  const manifest = JSON.parse(
    readFileSync(new URL(`../../packages/${directory}/package.json`, import.meta.url), 'utf8'),
  );
  if (manifest.name !== name || manifest.private || !manifest.version) {
    throw new Error(`SAP catalog references a non-publishable package: ${name}`);
  }
  return {
    name,
    version: manifest.version,
    dependencies: {
      ...manifest.dependencies,
      ...manifest.optionalDependencies,
      ...manifest.peerDependencies,
    },
  };
});
const content =
  '// Source package manifests after consolidation; not installed or registry-verified evidence.\n' +
  `export const packageSnapshot = ${JSON.stringify(snapshot, null, 2)} as const;\n`;
if (process.argv.includes('--check')) {
  if (readFileSync(snapshotPath, 'utf8') !== content) {
    throw new Error(
      'SAP package snapshot is stale; run node scripts/release/sync-sap-package-snapshot.mjs',
    );
  }
} else {
  writeFileSync(snapshotPath, content);
}
console.log(`Verified SAP template catalog snapshot for ${snapshot.length} packages`);
