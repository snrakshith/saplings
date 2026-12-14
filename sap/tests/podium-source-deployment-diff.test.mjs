import assert from 'node:assert/strict';
import { test } from 'node:test';
import { declaredResourceDiff } from '../server/modules/podium/infrastructure/deployment-diff.ts';
const desired = {
  kind: 'Deployment',
  metadata: { name: 'api', namespace: 'portal-app', labels: { 'app/name': 'api' } },
  spec: {
    replicas: 2,
    template: { spec: { containers: [{ name: 'api', image: 'expected-image' }] } },
  },
};
test('declared field diff detects changes without exposing values', () => {
  const observed = structuredClone(desired);
  observed.spec.replicas = 1;
  observed.spec.template.spec.containers[0].image = 'private-image';
  observed.metadata.labels['app/name'] = 'foreign-label';
  const result = declaredResourceDiff(desired, observed);
  assert.equal(result.action, 'verify-and-reapply');
  assert.deepEqual(result.fields, [
    { path: '/metadata/labels/app~1name', change: 'different' },
    { path: '/spec/replicas', change: 'different' },
    { path: '/spec/template/spec/containers/0/image', change: 'different' },
  ]);
  assert.doesNotMatch(JSON.stringify(result), /private-image|foreign-label|expected-image/);
});
test('missing and defaulted resource fields have distinct outcomes', () => {
  assert.equal(declaredResourceDiff(desired, null).action, 'create');
  const observed = structuredClone(desired);
  observed.spec.strategy = { type: 'RollingUpdate' };
  assert.equal(declaredResourceDiff(desired, observed).action, 'unchanged');
  delete observed.spec.replicas;
  assert.deepEqual(declaredResourceDiff(desired, observed).fields, [
    { path: '/spec/replicas', change: 'missing' },
  ]);
});
test('refuses unexpected resource identity', () => {
  for (const metadata of [
    { ...desired.metadata, name: 'foreign' },
    { ...desired.metadata, namespace: 'foreign' },
  ]) {
    assert.throws(
      () => declaredResourceDiff(desired, { ...desired, metadata }),
      /identity mismatch/,
    );
  }
  assert.throws(
    () => declaredResourceDiff(desired, { ...desired, kind: 'Secret' }),
    /identity mismatch/,
  );
});
test('bounds projected differences without suppressing truncation', () => {
  const resource = {
    ...desired,
    spec: Object.fromEntries(Array.from({ length: 150 }, (_, i) => ['field' + i, i])),
  };
  const result = declaredResourceDiff(resource, { ...resource, spec: {} });
  assert.equal(result.fields.length, 100);
  assert.equal(result.truncated, true);
  assert.equal(result.action, 'verify-and-reapply');
});
