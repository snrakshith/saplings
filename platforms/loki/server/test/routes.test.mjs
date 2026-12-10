import test from 'node:test';
import assert from 'node:assert/strict';
import { domains, resolveRoute } from '../src/domains.mjs';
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
];
for (const [url,id,path] of cases) test(url, () => {
  const route = resolveRoute(url);
  assert.equal(route.domain.id, id);
  assert.equal(route.path, path);
});
test('prefix boundaries and UI routes are not proxied', () => {
  for (const url of ['/forma','/lms/courses','/vaulta/login','/api/cms-other','/lms/api-other','/f/abc','/web-builder','/web-builder/api-other','/web-builderish/api/health']) assert.equal(resolveRoute(url), undefined);
});
test('internal ports are unique', () => assert.equal(new Set(domains.map(d => d.port)).size, domains.length));
