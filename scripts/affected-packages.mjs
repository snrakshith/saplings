import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export function affectedPackages(packages, changedPaths) {
  const byName = new Map(packages.map((pkg) => [pkg.name, pkg]));
  if (byName.size !== packages.length) throw Error('Duplicate workspace package name');
  const affected = new Set();
  for (const path of changedPaths) {
    const owner = packages.find((pkg) => path.startsWith(pkg.directory + '/'));
    if (owner) affected.add(owner.name);
    else return packages.map((pkg) => pkg.name).sort();
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const pkg of packages) {
      if (!affected.has(pkg.name) && pkg.dependencies.some((name) => affected.has(name))) {
        affected.add(pkg.name);
        changed = true;
      }
    }
  }
  return [...affected].sort();
}

export function readWorkspace(root) {
  return readdirSync(resolve(root, 'packages'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== 'xlox-ui')
    .map((entry) => {
      const directory = 'packages/' + entry.name;
      const manifest = JSON.parse(readFileSync(resolve(root, directory, 'package.json'), 'utf8'));
      return {
        name: manifest.name,
        directory,
        dependencies: [
          ...new Set(
            ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'].flatMap(
              (field) => Object.keys(manifest[field] ?? {}),
            ),
          ),
        ],
      };
    });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const base = process.argv[2];
  if (!base || !/^[a-f0-9]{40}$/.test(base)) throw Error('Provide a full base commit SHA');
  const paths = execFileSync(
    'git',
    ['diff', '--name-only', '--no-renames', '-z', base + '...HEAD'],
    { encoding: 'utf8' },
  )
    .split('\0')
    .filter(Boolean);
  console.log(JSON.stringify(affectedPackages(readWorkspace(process.cwd()), paths), null, 2));
}
