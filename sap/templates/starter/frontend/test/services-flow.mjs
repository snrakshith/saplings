import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

export async function verifyProductServices({ browser, page, webUrl, apiUrl, credentials }) {
  await page.setViewportSize({ width: 1280, height: 900 });
  const button = (name) => page.getByRole('button', { name, exact: true });
  async function operator(token, name) {
    const target = page.getByLabel('Workspace environment', { exact: true });
    await target.locator('option[value="default"]').waitFor({ state: 'attached' });
    if ((await target.inputValue()) !== 'default') await target.selectOption('default');
    assert.equal(await page.getByLabel('Target environment', { exact: true }).count(), 0);
    if (name === 'Switch operator') {
      await button('Disconnect service').waitFor();
    }
    await page.getByLabel('Application operator token').fill(token);
    await button(name).click();
  }

  await button('SaaS Operator Console').click();
  await page.getByRole('heading', { name: 'SaaS Operator Console', level: 1 }).waitFor();
  await operator(credentials.author, 'Connect service');
  await button('Refresh live data').click();
  await page.getByText('Target environment:', { exact: false }).waitFor();
  await button('Machine credentials').click();
  await page.getByRole('heading', { name: 'Application machine credentials' }).waitFor();
  await button('API explorer').click();
  await page.getByText('Runtime API explorer', { exact: true }).waitFor();
  await button('Operations workspaces').click();
  await button('Durable jobs').click();
  const schedule = page.getByLabel('Schedule time (local)');
  const localTime = (offset) => {
    const date = new Date(Date.now() + offset);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };
  const jobsResponse = () =>
    page.waitForResponse(
      (response) =>
        response.url().endsWith('/operations/jobs') &&
        response.request().method() === 'POST' &&
        response.ok(),
    );
  await schedule.fill(localTime(3600000));
  const scheduled = jobsResponse();
  await button('Schedule report').click();
  const { id: scheduledId } = await (await scheduled).json();
  const scheduledRow = page.getByRole('row').filter({ hasText: scheduledId });
  await scheduledRow.getByRole('button', { name: 'Reschedule report' }).waitFor();
  await schedule.fill(localTime(7200000));
  page.once('dialog', (dialog) => dialog.accept());
  const rescheduled = jobsResponse();
  await scheduledRow.getByRole('button', { name: 'Reschedule report' }).click();
  const changed = await (await rescheduled).json();
  assert.equal(changed.id, scheduledId);
  assert.equal(changed.status, 'queued');
  await scheduledRow.getByRole('button', { name: 'Cancel report' }).waitFor();
  page.once('dialog', (dialog) => dialog.accept());
  const cancelled = jobsResponse();
  await scheduledRow.getByRole('button', { name: 'Cancel report' }).click();
  assert.equal((await (await cancelled).json()).status, 'cancelled');
  await scheduledRow.getByRole('cell', { name: 'cancelled', exact: true }).waitFor();
  const queued = jobsResponse();
  await button('Queue starter report').click();
  const { id: reportId } = await (await queued).json();
  const reportRow = page.getByRole('row').filter({ hasText: reportId });
  for (let n = 0; n < 20; n++) {
    await reportRow.waitFor();
    if (await reportRow.getByRole('cell', { name: 'completed', exact: true }).count()) break;
    await page.waitForTimeout(500);
    await button('Refresh live data').click();
  }
  await reportRow.getByRole('cell', { name: 'completed', exact: true }).waitFor();
  await button('Generated reports').click();
  await page.getByRole('row').filter({ hasText: reportId }).waitFor();
  page.once('dialog', (dialog) => dialog.accept());
  const downloadEvent = page.waitForEvent('download');
  await button('Export report snapshot').click();
  const downloaded = await downloadEvent;
  assert.equal(downloaded.suggestedFilename(), 'starter-report-snapshot.json');
  const { sha256, ...snapshot } = JSON.parse(await readFile(await downloaded.path(), 'utf8'));
  assert.equal(sha256, createHash('sha256').update(JSON.stringify(snapshot)).digest('hex'));
  assert.equal(snapshot.environment, 'development');
  assert.ok(snapshot.items.some((item) => item.id === reportId));
  assert.ok(!snapshot.items.some((item) => item.id === scheduledId));
  await button('Disconnect service').click();
  await page
    .getByRole('navigation', { name: 'Tenants' })
    .getByRole('button', { name: 'Local workspace', exact: true })
    .click();
  await button('Remote Config').click();
  await operator(credentials.author, 'Connect service');
  assert.equal((await fetch(apiUrl + '/api/public/config/welcome')).status, 404);
  const draft = page.getByLabel('Draft JSON');
  await draft.fill('{"message":"Published starter welcome"}');
  await page
    .getByRole('region', { name: 'Changes from published JSON' })
    .getByText('Added message')
    .waitFor();
  await button('Save draft').click();
  await button('Submit for review').click();
  await button('Approve and publish').waitFor();
  assert.equal(await draft.getAttribute('readonly'), '');
  await button('Approve and publish').click();
  await page
    .getByRole('alert')
    .getByText(/distinct from the author/)
    .waitFor();
  await operator(credentials.reviewer, 'Switch operator');
  await button('Approve and publish').click();
  await page.getByText(/Published revision 1/).waitFor();
  const published = await fetch(apiUrl + '/api/public/config/welcome');
  const tag = published.headers.get('etag');
  assert.ok(tag);
  assert.equal(
    (await fetch(apiUrl + '/api/public/config/welcome', { headers: { 'If-None-Match': tag } }))
      .status,
    304,
  );

  await operator(credentials.author, 'Switch operator');
  await page.getByLabel('Document').selectOption('workspace');
  await draft.fill('{"message":"Private workspace settings"}');
  await button('Save draft').click();
  await button('Submit for review').click();
  await button('Approve and publish').waitFor();
  await operator(credentials.reviewer, 'Switch operator');
  await page.getByLabel('Document').selectOption('workspace');
  await button('Approve and publish').click();
  await page.getByText(/Published revision 1/).waitFor();
  assert.equal((await fetch(apiUrl + '/api/config/workspace')).status, 401);
  assert.equal((await fetch(apiUrl + '/api/public/config/workspace')).status, 404);

  await button('Miner').click();
  await operator(credentials.author, 'Connect service');
  const minerNav = page.getByRole('navigation', { name: 'Miner workspaces' });
  await minerNav.getByRole('button', { name: 'Cohorts & flags', exact: true }).click();
  await button('Save feature flag').click();
  await minerNav.getByRole('button', { name: 'Experiments', exact: true }).click();
  await page.getByLabel('Experiment flag').selectOption('starter-banner');
  await button('Save experiment draft').click();
  await button('Launch experiment').click();
  await page.getByText('onboarding · running', { exact: true }).waitFor();

  const visitor = await browser.newPage();
  try {
    await visitor.goto(webUrl + '/services');
    await visitor.getByText('Published starter welcome', { exact: true }).waitFor();
    assert.equal(await visitor.getByText('Private workspace settings', { exact: true }).count(), 0);
    await visitor.getByRole('button', { name: 'Allow analytics' }).click();
    await visitor.getByText('Analytics consent saved.', { exact: true }).waitFor();
    await visitor.getByRole('button', { name: 'Record browser event' }).click();
    await visitor.getByText('Browser event recorded.', { exact: true }).waitFor();
    await visitor.getByLabel('Starter member token').fill(credentials.member);
    await visitor.getByRole('button', { name: 'Sign in', exact: true }).click();
    await visitor.getByText('Private workspace settings', { exact: true }).waitFor();
    await visitor.getByText('Signed in and linked anonymous events.', { exact: true }).waitFor();
    await visitor.getByRole('button', { name: 'Record server event' }).click();
    await visitor.getByText('Server event recorded.', { exact: true }).waitFor();
    await visitor.getByRole('button', { name: 'Evaluate flag' }).click();
    await visitor.getByText('Flag enabled.', { exact: true }).waitFor();
    await visitor.getByRole('button', { name: 'Run experiment journey' }).click();
    await visitor.getByText(/Exposure and conversion recorded/).waitFor();

    await button('View results').click();
    const results = page.getByRole('region', { name: 'Miner results' });
    await results.getByRole('columnheader', { name: 'Conversion rate' }).waitFor();
    const variants = await results.getByRole('row').all();
    const converted = await Promise.all(
      variants.slice(1).map(async (row) => Number(await row.getByRole('cell').nth(1).innerText())),
    );
    assert.equal(
      converted.reduce((total, count) => total + count, 0),
      1,
    );
    await page.getByLabel('Event', { exact: true }).fill('starter.viewed');
    await button('Save and run report').click();
    await results.getByText('1 event · 1 unique subject', { exact: true }).waitFor();
    // Starter enforces five distinct subjects. Do not weaken that policy for UI acceptance.
    await page.getByLabel('Report type').selectOption('stickiness');
    await page.getByLabel('Event', { exact: true }).fill('starter.viewed');
    await button('Run insight').click();
    await page.getByRole('alert').filter({ hasText: 'minimum distinct-subject policy' }).waitFor();
    const reportFrom = page.getByLabel('Start day (UTC)', { exact: true });
    const reportThrough = page.getByLabel('Through day (UTC)', { exact: true });
    const previousFrom = await reportFrom.inputValue();
    const previousThrough = await reportThrough.inputValue();
    const emptyDay = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
    await reportFrom.fill(emptyDay);
    await reportThrough.fill(emptyDay);
    await button('Run insight').click();
    await results.getByRole('region', { name: 'Active days distribution' }).waitFor();
    await page.getByLabel('Report type').selectOption('paths');
    await page.getByLabel('Event', { exact: true }).fill('starter.viewed');
    await button('Run insight').click();
    await results.getByRole('region', { name: 'Next event transitions' }).waitFor();
    await page.getByLabel('Report type').selectOption('multi-trend');
    await page.getByLabel('Series 1 event', { exact: true }).selectOption('starter.viewed');
    await page.getByLabel('Series 2 event', { exact: true }).selectOption('starter.viewed');
    await page.getByLabel('Formula (optional, two series only)').selectOption('ratio');
    await button('Run insight').click();
    await results.getByText('Formula: A ÷ B. Null means undefined.', { exact: true }).waitFor();
    await page.getByLabel('Report type').selectOption('journey');
    await page.getByLabel('Event', { exact: true }).fill('starter.viewed');
    await button('Run insight').click();
    await results.getByRole('region', { name: 'Observed multi-step journeys' }).waitFor();
    await page.getByLabel('Report type').selectOption('retention-matrix');
    await page.getByLabel('First event', { exact: true }).fill('starter.viewed');
    await page.getByLabel('Return event', { exact: true }).fill('starter.viewed');
    await button('Run insight').click();
    await results
      .getByText('No qualifying cohorts in complete observed periods.', { exact: true })
      .waitFor();
    await page.getByLabel('Report type').selectOption('lifecycle');
    await page.getByLabel('Event', { exact: true }).fill('starter.viewed');
    await button('Run insight').click();
    await results.getByRole('img', { name: /Active subjects/ }).waitFor();
    await reportFrom.fill(previousFrom);
    await reportThrough.fill(previousThrough);
    await page.getByLabel('Report type').selectOption('trend');
    // Batch 24: seed real consented product/campaign events through the Starter HTTP API.
    const anchor = Date.now() - 86400000;
    for (const [i, name, properties] of [
      [0, 'product.signup.v1', { channel: 'web' }],
      [1, 'product.activated.v1', { channel: 'web' }],
      [2, 'campaign.touch.v1', { source: 'email', medium: 'email' }],
      [3, 'campaign.conversion.v1', {}],
      [4, 'coupon.redeemed.v1', { code: 'FIXTURE' }],
      [5, 'coupon.converted.v1', { code: 'FIXTURE' }],
    ]) {
      const response = await visitor.request.post(webUrl + '/api/miner/events', {
        data: {
          id: 'batch24-' + anchor + '-' + i,
          name,
          at: new Date(anchor).toISOString(),
          properties,
        },
      });
      assert.equal(response.status(), 200, await response.text());
    }
    await minerNav.getByRole('button', { name: 'Product KPIs', exact: true }).click();
    const product = page.getByRole('region', { name: 'Product analytics' });
    await product.getByLabel('Through day').fill(new Date(anchor).toISOString().slice(0, 10));
    await product.getByRole('button', { name: 'Run product metrics' }).click();
    await product.getByText('1 / 1 (100.0%)', { exact: true }).waitFor();
    await product.getByLabel('Dashboard key').fill('batch24-dashboard');
    await product.getByLabel('Dashboard name').fill('Batch 24 dashboard');
    await product.getByRole('button', { name: 'Save dashboard' }).click();
    await product.getByText('Dashboard saved.', { exact: true }).waitFor();
    await product.getByText(/Batch 24 dashboard ·/).waitFor();
    await product.getByRole('button', { name: 'Run campaign analytics' }).click();
    await product
      .getByRole('table', { name: 'Coupon telemetry' })
      .getByRole('cell', { name: 'FIXTURE', exact: true })
      .waitFor();
    await minerNav.getByRole('button', { name: 'Insights', exact: true }).click();
    await page.getByLabel('Report ID').fill('batch24-funnel');
    await page.getByLabel('Report type').selectOption('funnel');
    await page
      .getByLabel('Ordered events, separated by commas')
      .fill('product.signup.v1,product.activated.v1');
    await button('Save and run report').click();
    const funnel = results.getByRole('region', { name: 'All subjects' });
    await funnel.getByText(/^product\.signup\.v1: 1 reached/).waitFor();
    await funnel.getByText(/^product\.activated\.v1: 1 reached/).waitFor();
    await minerNav.getByRole('button', { name: 'Boards', exact: true }).click();
    const boards = page.getByRole('region', { name: 'Insight boards' });
    await boards.getByLabel('Insight board ID').fill('acceptance-board');
    await boards.getByLabel('Insight board name').fill('Acceptance board');
    await boards.getByRole('checkbox', { name: 'batch24-funnel', exact: true }).check();
    await boards.getByLabel('Widget title for batch24-funnel').fill('Onboarding conversion');
    await boards.getByRole('button', { name: 'Save insight board' }).click();
    await boards.getByText('Insight board saved.', { exact: true }).waitFor();
    await boards.getByRole('button', { name: 'Run board acceptance-board' }).click();
    await boards.getByRole('button', { name: 'Export board CSV' }).waitFor();
    await boards.getByRole('heading', { name: 'Onboarding conversion', exact: true }).waitFor();
    await minerNav.getByRole('button', { name: 'Alerts & subscriptions', exact: true }).click();
    const rules = page.getByRole('region', { name: 'Analytics rules' });
    await rules.getByLabel('Rule ID').fill('acceptance-rule');
    await rules.getByLabel('Saved insight').selectOption('batch24-funnel');
    await rules.getByRole('button', { name: 'Save analytics rule' }).click();
    await rules.getByText('Analytics rule saved.', { exact: true }).waitFor();
    await rules.getByRole('button', { name: 'Check rule acceptance-rule' }).click();
    await rules.getByText('Manual check: ready', { exact: true }).waitFor();
    await visitor.getByRole('button', { name: 'Sign out' }).click();
    await visitor.getByText('Signed out.', { exact: true }).waitFor();
    assert.equal(await visitor.getByText('Private workspace settings', { exact: true }).count(), 0);
  } finally {
    await visitor.close();
  }
}
