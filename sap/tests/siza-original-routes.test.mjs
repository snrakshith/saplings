// Preserved original contract regression; legacy architecture assertions are reference evidence only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { domains, resolveRoute } from '../server/modules/siza/_source/shared/domains.mjs';
const cases = [
  ['/api/config/foo?x=1','platform','/api/config/foo?x=1'],
  ['/api/dcs/flags','platform','/api/dcs/flags'],
  ['/api/cms/documents','platform','/api/cms/documents'],
  ['/api/health','platform','/api/health'],
  ['/typeform/api/forms','forma','/api/forms'],
  ['/typeform/api/responses','forma','/api/responses'],
  ['/lms/api/auth/login','lms','/api/auth/login'],
  ['/lms/api/courses','lms','/api/courses'],
  ['/notes/api/tasks','task-master','/api/tasks'],
  ['/api/dm/files/upload','vaulta','/api/dm/files/upload'],
  ['/content-studio/api/auth/login','cms','/api/auth/login'],
  ['/content-studio/api/models','cms','/api/models'],
  ['/content-studio/health','cms','/health'],
  ['/web-builder/api/health','web-builder','/api/health'],
  ['/web-builder/api/auth/register','web-builder','/api/auth/register'],
  ['/web-builder/api/auth/login','web-builder','/api/auth/login'],
  ['/web-builder/api/auth/me','web-builder','/api/auth/me'],
  ['/web-builder/api/projects?status=draft','web-builder','/api/projects?status=draft'],
  ['/web-builder/api/projects/project1/pages/page1','web-builder','/api/projects/project1/pages/page1'],
  ['/business-suite/api/v2/catalog','business-suite','/api/v2/catalog'],
  ['/business-suite/api/integrations/receipts','business-suite','/api/integrations/receipts'],
  ['/typeform/api/responses/integration/123','forma','/api/responses/integration/123'],
  ['/business-suite/api/me?x=1','business-suite','/api/me?x=1'],
  ['/business-suite/health','business-suite','/health'],
  ['/business-suite/governance/consent/v1/decisions','consent','/v1/decisions'],
  ['/business-suite/governance/compliance/v1/control-checks?limit=10','compliance','/v1/control-checks?limit=10'],
  ['/business-suite/governance/consent/health','consent','/health'],
  ['/business-suite/governance/compliance/health','compliance','/health'],
];
for (const [url,id,path] of cases) test(url, () => {
  const route = resolveRoute(url);
  assert.equal(route.domain.id, id);
  assert.equal(route.path, path);
});
test('prefix boundaries and UI routes are not proxied', () => {
  for (const url of ['/forma','/lms/courses','/vaulta/login','/api/cms-other','/lms/api-other','/f/abc','/web-builder','/web-builder/api-other','/web-builderish/api/health','/business-suite','/business-suite/api-other','/internal/workspace-events','/business-suite/internal/workspace-events','/governance','/governance/consent/v1/decisions','/governance/compliance/health','/business-suite/governance','/business-suite/governance/consent/banners','/business-suite/governance/consent/v10','/business-suite/governance/compliance/health-other']) assert.equal(resolveRoute(url), undefined);
});
test('internal ports are unique', () => assert.equal(new Set(domains.map(d => d.port)).size, domains.length));
test('governance is explicitly development only', () => {
  assert.deepEqual(domains.filter(d => d.developmentOnly).map(d => d.id), ['consent', 'compliance']);
});
