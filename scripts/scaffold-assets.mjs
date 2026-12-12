import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const templateRoot = 'platforms/podium/templates';
const profileId = /^[a-z][a-z0-9-]*$/;
const assetPart = /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/;

/** The same checked-in scaffold manifest and assets back both Podium and MCP. */
export function readScaffoldManifest(root) {
  return JSON.parse(
    readFileSync(join(root, templateRoot, 'starter/scaffolds/manifest.json'), 'utf8'),
  );
}

/** Keep logical archive paths independent of the source tree location. */
export function readScaffoldAssets(root, profiles) {
  return Object.fromEntries(
    profiles.map((profile) => {
      if (!profileId.test(profile.id)) throw Error('Invalid scaffold profile');
      return [
        'scaffold-' + profile.id,
        profile.files.map((file) => {
          if (typeof file !== 'string' || file.split('/').some((part) => !assetPart.test(part)))
            throw Error('Invalid scaffold file');
          const path = 'starter/scaffolds/' + profile.id + '/' + file;
          const content = readFileSync(join(root, templateRoot, path), 'utf8');
          if (Buffer.byteLength(content) > 65536)
            throw Error('Scaffold asset exceeds limit: ' + path);
          return { path, content };
        }),
      ];
    }),
  );
}
