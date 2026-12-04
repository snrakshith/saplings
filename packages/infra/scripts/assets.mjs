import { readFileSync, lstatSync, realpathSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';

/** Read only explicitly listed package assets, never arbitrary workspace/state files. */
export function readInfrastructureAssets(root) {
  const base = realpathSync(resolve(root, 'packages/infra'));
  const groups = JSON.parse(readFileSync(join(base, 'assets.json'), 'utf8'));
  return Object.fromEntries(
    Object.entries(groups).map(([id, paths]) => [
      id,
      paths.map((path) => {
        if (
          typeof path !== 'string' ||
          (![
            'opentofu/aws/.terraform.lock.hcl',
            'opentofu/state-bootstrap/.terraform.lock.hcl',
          ].includes(path) &&
            path.split('/').some((part) => !/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(part)))
        )
          throw Error('Invalid infrastructure asset path');
        const source = join(base, path);
        if (!lstatSync(source).isFile() || !realpathSync(source).startsWith(base + sep))
          throw Error('Invalid infrastructure asset: ' + path);
        const content = readFileSync(source, 'utf8');
        if (Buffer.byteLength(content) > 65536) throw Error('Infrastructure asset too large');
        return { path: 'infra/' + path, content };
      }),
    ]),
  );
}
