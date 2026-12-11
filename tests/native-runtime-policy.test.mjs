import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createDeepLinkResolver } from '../packages/uikit/src/client/deep-links.ts';
import { evaluateRollout, releaseSupported } from '../packages/uikit/src/remote-config/rollout.ts';
import { createLocalTelemetry } from '../packages/observability/src/native.ts';

test('links are exact and cannot bypass session gates', () => {
  const resolve = createDeepLinkResolver({
    origin: 'https://app.example.test',
    routes: { '/help': { route: 'Help' }, '/tasks': { route: 'Tasks', requiresSession: true } },
  });
  assert.equal(resolve('https://app.example.test/help', false), 'Help');
  assert.equal(resolve('https://app.example.test/tasks', false), undefined);
  assert.equal(resolve('https://app.example.test/tasks', true), 'Tasks');
  for (const url of [
    'https://app.example.test.evil.test/help',
    'https://app.example.test/help?token=secret',
    'https://app.example.test/%68elp',
    'https://app.example.test/other/../help',
  ])
    assert.equal(resolve(url, true), undefined);
});

test('rollout is stable, version-gated and instantly reversible', () => {
  const policy = { enabled: true, percentage: 100, minimumVersion: '1.2.0' };
  assert.equal(releaseSupported('1.10.0', '1.2.0'), true);
  assert.equal(evaluateRollout(policy, '1.1.9', 'subject'), false);
  assert.equal(evaluateRollout(policy, '1.2.0', 'subject'), true);
  assert.equal(evaluateRollout({ ...policy, enabled: false }, '1.2.0', 'subject'), false);
  assert.equal(evaluateRollout({ ...policy, percentage: 0 }, '1.2.0', 'subject'), false);
});

test('local telemetry drops pre-consent events and erases on revocation', () => {
  const telemetry = createLocalTelemetry(['saved']);
  telemetry.record('saved');
  assert.equal(telemetry.snapshot().saved, 0);
  telemetry.setConsent(true);
  telemetry.record('saved');
  assert.equal(telemetry.snapshot().saved, 1);
  telemetry.setConsent(false);
  assert.equal(telemetry.snapshot().saved, 0);
  assert.throws(() => telemetry.record('unknown'));
});
