import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  saasFeatures,
  expansionCandidates,
  expansionProfiles,
  packageExpansions,
  crossCuttingExpansions,
  resolveExpansion,
  planExpansionProfile,
} from '../packages/catalog/src/index.ts';
import { createCatalog } from '../packages/mcp/src/catalog.ts';
import { discoveryTools } from '../packages/mcp/src/tools/discovery/index.ts';

test('expansion candidates reconcile to existing feature IDs and dependency graph', () => {
  assert.equal(expansionCandidates.length, 50);
  assert.equal(packageExpansions.length, 22);
  assert.equal(crossCuttingExpansions.length, 25);
  assert.equal(expansionProfiles.length, 10);
  const features = new Set(saasFeatures.map(({ id }) => id));
  const ids = new Set(expansionCandidates.map(({ id }) => id));
  assert.equal(ids.size, 50);
  for (const candidate of expansionCandidates) {
    assert.ok(candidate.featureIds.every((id) => features.has(id)));
    assert.ok(candidate.acceptance.length > 0);
  }
  for (const capability of crossCuttingExpansions) assert.ok(ids.has(capability.candidate));
  const plan = resolveExpansion([...ids]);
  assert.equal(plan.candidates.length, 50);
  const positions = new Map(plan.candidates.map(({ id }, index) => [id, index]));
  for (const item of plan.candidates)
    for (const dependency of item.dependencies)
      assert.ok(positions.get(dependency) < positions.get(item.id));
  assert.equal(plan.qualified, false);
});

test('profiles resolve a deterministic closure without claiming runtime implementation', () => {
  for (const { id } of expansionProfiles) {
    const plan = planExpansionProfile(id);
    assert.deepEqual(plan, planExpansionProfile(id));
    assert.equal(plan.previewOnly, true);
    assert.equal(plan.qualified, false);
    assert.equal(new Set(plan.candidates.map((item) => item.id)).size, plan.candidates.length);
  }
  assert.throws(() => planExpansionProfile('unknown'), /Unknown expansion profile/);
  assert.throws(() => resolveExpansion(['unknown']), /Unknown expansion candidate/);
  const candidate = expansionCandidates[0];
  assert.throws(() => resolveExpansion([candidate.id], [candidate, candidate]), /Duplicate/);
  assert.throws(
    () => resolveExpansion([candidate.id], [{ ...candidate, dependencies: [candidate.id] }]),
    /cycle/,
  );
});

test('MCP exposes preview-only domain plans', async () => {
  const tools = discoveryTools(createCatalog({ packages: [] }));
  const list = tools.find((tool) => tool.name === 'list_expansion_candidates');
  const plan = tools.find((tool) => tool.name === 'plan_saas_expansion');
  assert.equal((await list.run({})).length, 50);
  assert.equal((await plan.run({ profile: 'ai-saas' })).previewOnly, true);
  assert.throws(() => plan.run({ profile: 'unknown' }), /Unknown expansion profile/);
});
