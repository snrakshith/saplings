import {
  createDevSecOpsPlan,
  createReferencePlan,
  listInfrastructureCapabilities,
} from '@saplings/infra';
import type { Catalog } from '../../catalog.js';
import { createGenerators } from '../../generators/index.js';
import { schema } from '../../validation/index.js';
import type { ToolDefinition } from '../../types.js';

export function infrastructureTools(catalog: Catalog): ToolDefinition[] {
  const generators = createGenerators(catalog);
  const names = {
    aws: 'generate_aws_infra',
    'aws-state-bootstrap': 'generate_aws_state_bootstrap',
    'application-helm': 'generate_application_helm',
    operations: 'generate_infrastructure_operations',
    'quality-runner': 'generate_quality_runner',
    observability: 'generate_observability',
    telemetry: 'generate_telemetry_reference',
    infisical: 'generate_infisical_reference',
    helm: 'generate_helm_chart',
    kubernetes: 'generate_kubernetes',
  };
  return [
    ...listInfrastructureCapabilities().map(({ id, description }) => ({
      name: names[id],
      description,
      inputSchema: schema(),
      run: () => createReferencePlan(id, (capability) => catalog.template(capability)),
    })),
    {
      name: 'generate_devsecops',
      description: 'Preview source security workflow and fail-closed report checker.',
      inputSchema: schema(),
      run: () => {
        const plan = createDevSecOpsPlan('source');
        const evidence = catalog.template('security');
        if (!evidence.length) throw Error('Security evidence assets unavailable');
        return { ...plan, files: [...plan.files, ...evidence] };
      },
    },
    {
      name: 'generate_container_devsecops',
      description: 'Preview disposable container scan, SBOM and local DAST workflow.',
      inputSchema: schema(),
      run: () => {
        const plan = createDevSecOpsPlan('container');
        const evidence = catalog.template('security');
        if (!evidence.length) throw Error('Security evidence assets unavailable');
        return { ...plan, files: [...plan.files, ...evidence] };
      },
    },
    {
      name: 'generate_pipeline',
      description: 'Preview a pinned npm CI workflow; does not run it.',
      inputSchema: schema(),
      run: () => generators.pipeline(),
    },
  ];
}
