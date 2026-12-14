// Keep each existing domain's dependency versions, environment and database isolated.
export const domains = [
  { id: 'platform', port: 5101, cwd: '.', args: ['src/server.js'], routes: [['/api/config','/api/config'], ['/api/dcs','/api/dcs'], ['/api/cms','/api/cms'], ['/api/health','/api/health']] },
  { id: 'forma', port: 5102, cwd: 'domains/forma', args: ['-r','dotenv/config','-r','ts-node/register/transpile-only','src/index.ts'], routes: [['/typeform/api','/api']] },
  { id: 'lms', port: 5103, cwd: 'domains/lms', args: ['-r','dotenv/config','src/server.js'], routes: [['/lms/api','/api']] },
  { id: 'task-master', port: 5104, cwd: 'domains/task-master', args: ['-r','dotenv/config','src/index.js'], routes: [['/notes/api','/api']] },
  { id: 'vaulta', port: 5105, cwd: 'domains/vaulta', args: ['-r','dotenv/config','src/server.js'], routes: [['/api/dm','/api/dm']] },
  { id: 'cms', port: 5106, cwd: 'domains/cms/apps/api', args: ['-r','dotenv/config','--import','tsx','src/index.ts'], routes: [['/content-studio/api','/api'], ['/content-studio/health','/health']] },
  { id: 'web-builder', port: 5107, cwd: 'domains/web-builder', args: ['src/server.js'], routes: [['/web-builder/api','/api']] },
  { id: 'business-suite', port: 5108, cwd: 'domains/business-suite/apps/api', args: ['--import','tsx','src/index.ts'], routes: [['/business-suite/api','/api'], ['/business-suite/health','/health']] },
  { id: 'consent', port: 5109, cwd: 'domains/business-suite/apps/consent-api', args: ['--import','tsx','src/index.ts'], developmentOnly: true, routes: [['/business-suite/governance/consent/v1','/v1'], ['/business-suite/governance/consent/health','/health']] },
  { id: 'compliance', port: 5110, cwd: 'domains/business-suite/apps/compliance-api', args: ['--import','tsx','src/index.ts'], developmentOnly: true, routes: [['/business-suite/governance/compliance/v1','/v1'], ['/business-suite/governance/compliance/health','/health']] },
];

export function resolveRoute(url) {
  const i = url.indexOf('?');
  const pathname = i === -1 ? url : url.slice(0, i);
  const query = i === -1 ? '' : url.slice(i);
  for (const domain of domains) {
    for (const [prefix, destination] of domain.routes) {
      if (pathname === prefix || pathname.startsWith(prefix + '/')) {
        return { domain, path: destination + pathname.slice(prefix.length) + query };
      }
    }
  }
  return undefined;
}
