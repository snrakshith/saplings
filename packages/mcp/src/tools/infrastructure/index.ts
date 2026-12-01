import type { Catalog } from '../../catalog.js';
import { createGenerators } from '../../generators/index.js';
import { schema } from '../../validation/index.js';
import type { ToolDefinition } from '../../types.js';

export function infrastructureTools(catalog: Catalog): ToolDefinition[] {
  const generators = createGenerators(catalog);
  return [
    {
      name: 'generate_aws_infra',
      description: 'Preview the checked-in OpenTofu AWS infrastructure; never provision resources.',
      inputSchema: schema(),
      run: () => ({
        files: catalog.template('aws'),
        commands: ['tofu fmt -check -recursive', 'tofu init -backend=false', 'tofu validate'],
        notes: ['Review costs, IAM, region, TLS, network isolation and plan before any apply.'],
      }),
    },
    {
      name: 'generate_pipeline',
      description: 'Preview a pinned npm CI workflow; does not run it.',
      inputSchema: schema(),
      run: () => generators.pipeline(),
    },
    {
      name: 'generate_helm_chart',
      description: 'Return the bundled Saplings quality runner Helm chart as an editable preview.',
      inputSchema: schema(),
      run: () => ({
        files: catalog.template('helm'),
        commands: [
          'helm lint infra/helm/sapling-quality',
          'helm template quality infra/helm/sapling-quality',
        ],
        notes: [
          'Replace placeholder image and environment values. Does not install or deploy the chart.',
        ],
      }),
    },
    {
      name: 'generate_kubernetes',
      description: 'Preview existing canonical Starter API and worker deployment manifests.',
      inputSchema: schema(),
      run: () => ({
        files: catalog.template('kubernetes'),
        notes: [
          'Requires a real image, managed secrets, network policy, TLS, migrations and staging validation.',
        ],
      }),
    },
  ];
}
