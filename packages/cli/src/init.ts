import { writeFile } from 'node:fs/promises';

export async function initializeQualityConfig(path: string, baseUrl = 'http://127.0.0.1:5173') {
  const url = new URL(baseUrl);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new Error('Invalid frontend URL');
  const config = {
    name: 'my-web-app',
    environment: 'local',
    frontend: { baseUrl: url.href, routes: ['/'], browsers: ['chromium'] },
    profiles: { pr: ['frontend:accessibility'] },
  };
  await writeFile(path, 'export default ' + JSON.stringify(config, null, 2) + ';\n', {
    encoding: 'utf8',
    flag: 'wx',
  });
}
