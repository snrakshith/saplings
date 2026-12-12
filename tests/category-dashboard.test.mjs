import assert from 'node:assert/strict';
import { test } from 'vitest';
import { categoryDashboard } from '../packages/mcp/src/generators/category-dashboard.ts';
import { dashboardMetrics } from '../platforms/podium/templates/_shared/packages/domain/dashboard.mjs';

test('category metrics use actual loaded records and reject unsafe aggregate values', () => {
  const profile = categoryDashboard('api-as-a-service');
  assert.deepEqual(
    dashboardMetrics(profile, [{ result: { quantity: 5 } }, { result: { quantity: 2 } }]).map(
      ({ value }) => value,
    ),
    [7],
  );
  assert.equal(dashboardMetrics(profile, [{ result: { quantity: '5' } }])[0].value, null);
  assert.equal(
    dashboardMetrics(profile, [
      { result: { quantity: Number.MAX_SAFE_INTEGER } },
      { result: { quantity: 1 } },
    ])[0].value,
    null,
  );
  const internal = categoryDashboard('internal-enterprise-tools');
  assert.deepEqual(
    dashboardMetrics(internal, [
      { result: { amountMinor: 120000, requiresApproval: true, status: 'approved' } },
      { result: { amountMinor: 2000, requiresApproval: false, status: 'submitted' } },
      { result: { amountMinor: 1000, requiresApproval: false, status: 'withdrawn' } },
    ]).map(({ value }) => value),
    [123000, 1, 1],
  );
  assert.throws(() => categoryDashboard('__proto__'));
  assert.throws(() => categoryDashboard('project-management'));
  assert.throws(() => categoryDashboard('white-label-saas'));
  assert.throws(() => categoryDashboard('ai-saas'));
  assert.throws(() => categoryDashboard('b2b-saas'));
  assert.throws(() => categoryDashboard('b2c-saas'));
  assert.throws(() => categoryDashboard('data-analytics-saas'));
  assert.throws(() => categoryDashboard('enterprise-saas'));
});

test('each category has a distinct theme and bounded metrics', () => {
  const ids = ['api-as-a-service', 'mobile-saas', 'internal-enterprise-tools'];
  const profiles = ids.map(categoryDashboard);
  assert.equal(new Set(profiles.map(({ primary }) => primary)).size, ids.length);
  for (const profile of profiles) {
    assert.match(profile.primary, /^#[0-9a-f]{6}$/);
    assert.ok(profile.metrics.length > 0 && profile.metrics.length <= 3);
    const linear = (channel) =>
      channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    const channels = profile.primary
      .slice(1)
      .match(/../g)
      .map((value) => linear(parseInt(value, 16) / 255));
    const luminance = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
    assert.ok(1.05 / (luminance + 0.05) >= 4.5, profile.title);
  }
});
