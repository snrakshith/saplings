import { cp, mkdir } from 'node:fs/promises';
const root = new URL('../', import.meta.url);
await mkdir(new URL('dist/validation/', root), { recursive: true });
await cp(new URL('src/validation/compat/', root), new URL('dist/validation/compat/', root), {
  recursive: true,
});
await mkdir(new URL('dist/storage/', root), { recursive: true });
for (const name of ['index.mjs', 'index.d.mts']) {
  await cp(new URL('src/storage/' + name, root), new URL('dist/storage/' + name, root));
}
