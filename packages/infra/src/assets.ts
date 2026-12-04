import { readFileSync } from 'node:fs';
import { createReferencePlan, type ReferenceCapability } from './references.js';
import { createDevSecOpsPlan, type SecurityPipelineProfile } from './security-pipeline.js';
import type { InfrastructureFile } from './workload.js';

export type BundledAsset =
  | 'aws'
  | 'aws-state-bootstrap'
  | 'helm'
  | 'kubernetes'
  | 'quality'
  | 'operations'
  | 'quality-runner'
  | 'application-helm'
  | 'telemetry'
  | 'security'
  | 'infisical';

function snapshot(): Record<BundledAsset, InfrastructureFile[]> {
  return JSON.parse(readFileSync(new URL('./assets.json', import.meta.url), 'utf8'));
}

/** Node-only, allowlisted release assets; no arbitrary filesystem path access. */
export function listBundledAssets(): BundledAsset[] {
  return Object.keys(snapshot()) as BundledAsset[];
}

export function loadBundledAssets(id: BundledAsset): InfrastructureFile[] {
  const assets = snapshot();
  if (!Object.hasOwn(assets, id)) throw Error('Unknown infrastructure asset group');
  return assets[id].map(({ path, content }) => ({ path, content }));
}

export function createBundledReferencePlan(id: Exclude<ReferenceCapability, 'observability'>) {
  return createReferencePlan(id, (capability) => {
    if (capability === 'observability') throw Error('Observability requires a host asset source');
    return loadBundledAssets(capability);
  });
}

/** Complete materializable workflow, including the canonical report gate. */
export function createBundledDevSecOpsPlan(profile: SecurityPipelineProfile = 'source') {
  const plan = createDevSecOpsPlan(profile);
  return { ...plan, files: [...plan.files, ...loadBundledAssets('security')] };
}
