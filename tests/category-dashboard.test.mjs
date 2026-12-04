import assert from 'node:assert/strict';
import { test } from 'vitest';
import { categoryDashboard } from '../packages/mcp/src/generators/category-dashboard.ts';
import { dashboardMetrics } from '../templates/_shared/packages/domain/dashboard.mjs';

test('category metrics use actual loaded records and reject unsafe aggregate values', () => {
  const profile = categoryDashboard('b2b-saas');
  assert.deepEqual(
    dashboardMetrics(profile, [
      { result: { seats: 5, totalMinor: 6000 } },
      { result: { seats: 2, totalMinor: 2400 } },
    ]).map(({ value }) => value),
    [7, 8400],
  );
  assert.equal(dashboardMetrics(profile, [{ result: { seats: '5' } }])[0].value, null);
  assert.equal(
    dashboardMetrics(profile, [
      { result: { seats: Number.MAX_SAFE_INTEGER } },
      { result: { seats: 1 } },
    ])[0].value,
    null,
  );
  const governance = categoryDashboard('enterprise-saas');
  assert.deepEqual(
    dashboardMetrics(governance, [
      { result: { status: 'approved' } },
      { result: { status: 'pending-review' } },
      { result: { status: 'withdrawn' } },
    ]).map(({ value }) => value),
    [1, 1],
  );
  assert.throws(() => categoryDashboard('__proto__'));
  assert.throws(() => categoryDashboard('project-management'));
  assert.throws(() => categoryDashboard('white-label-saas'));
  assert.throws(() => categoryDashboard('ai-saas'));
});

test('each category has a distinct theme and bounded metrics', () => {
  const ids = [
    'b2b-saas',
    'b2c-saas',
    'api-as-a-service',
    'enterprise-saas',
    'mobile-saas',
    'data-analytics-saas',
    'internal-enterprise-tools',
  ];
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
