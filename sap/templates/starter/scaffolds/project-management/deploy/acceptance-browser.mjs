import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';

async function main() {
  if (process.env.PROJECT_ACCEPTANCE_CONFIRM !== 'disposable-staging')
    throw new Error('Explicit disposable staging confirmation required');
  const origin = process.env.PROJECT_STAGING_ORIGIN;
  const ownerState = process.env.PROJECT_OWNER_STORAGE_STATE;
  const viewerState = process.env.PROJECT_VIEWER_STORAGE_STATE;
  const tenant = process.env.PROJECT_EXPECTED_TENANT;
  if (
    !origin ||
    new URL(origin).protocol !== 'https:' ||
    new URL(origin).origin !== origin ||
    !ownerState ||
    !viewerState ||
    !tenant ||
    ownerState === viewerState
  )
    throw new Error('Staging HTTPS origin, two independent browser states and tenant required');
  const browser = await chromium.launch();
  try {
    const owner = await browser.newContext({ storageState: ownerState });
    const viewer = await browser.newContext({ storageState: viewerState });
    const session = async (context) => {
      const response = await context.request.get(origin + '/api/session', {
        maxRedirects: 0,
      });
      assert.equal(response.status(), 200);
      return response.json();
    };
    const a = await session(owner);
    const b = await session(viewer);
    assert.equal(a.tenantId, tenant);
    assert.equal(b.tenantId, tenant);
    assert.notEqual(a.actorId, b.actorId);
    assert.ok(a.permissions.includes('projects:write'));
    assert.ok(!b.permissions.includes('projects:write'));
    const health = await owner.request.get(origin + '/ready', { maxRedirects: 0 });
    assert.equal(health.status(), 200);
    assert.ok(health.headers()['strict-transport-security']);
    assert.ok(health.headers()['content-security-policy']);
    const cookies = await owner.cookies(origin);
    const cookie = cookies.find((item) => item.name === '__Host-project-session');
    assert.ok(cookie?.httpOnly && cookie.secure && cookie.path === '/');
    const page = await owner.newPage();
    const errors = [];
    page.on('pageerror', () => errors.push('browser error'));
    await page.goto(origin);
    await page.getByText('Tenant: ' + tenant, { exact: true }).waitFor();
    const name = 'Acceptance ' + randomUUID();
    await page.getByLabel('Project name').fill(name);
    await page.getByRole('button', { name: 'Create project' }).click();
    await page.getByRole('cell', { name, exact: true }).waitFor();
    await page.reload();
    await page.getByRole('cell', { name, exact: true }).waitFor();
    const denied = await viewer.request.post(origin + '/api/projects', {
      headers: { origin, 'idempotency-key': randomUUID() },
      data: { name: 'Forbidden acceptance mutation' },
      maxRedirects: 0,
    });
    assert.equal(denied.status(), 403);
    const csrf = await owner.request.post(origin + '/api/projects', {
      headers: { origin: 'https://untrusted.example.test', 'idempotency-key': randomUUID() },
      data: { name: 'Forbidden cross-origin mutation' },
      maxRedirects: 0,
    });
    assert.equal(csrf.status(), 403);
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('link', { name: 'Sign in with identity provider' }).waitFor();
    assert.equal(
      (await owner.request.get(origin + '/api/session', { maxRedirects: 0 })).status(),
      401,
    );
    assert.deepEqual(errors, []);
    console.log(
      'Staging browser acceptance passed: TLS, cookies, RBAC, CSRF, persistence, logout.',
    );
  } finally {
    await browser.close();
  }
}

main().catch(() => {
  console.error('Staging browser acceptance failed. Review sanitized staging diagnostics.');
  process.exitCode = 1;
});
