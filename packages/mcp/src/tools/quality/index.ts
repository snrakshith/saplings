import type { Catalog } from '../../catalog.js';
import { schema } from '../../validation/index.js';
import type { ToolDefinition } from '../../types.js';

export function qualityTools(catalog: Catalog): ToolDefinition[] {
  return [
    {
      name: 'generate_quality_config',
      description: 'Preview the actual full-stack quality configuration and dry-run command.',
      inputSchema: schema(),
      run: () => ({
        files: catalog.template('quality'),
        commands: [
          'sapling quality run --config starter/examples/configs/fullstack-quality-profile.ts --profile pr --dry-run',
        ],
        notes: [
          'Review configured targets and engines before execution; the server does not execute them.',
        ],
      }),
    },
    {
      name: 'assess_production_readiness',
      description:
        'Return catalog reference coverage and required release evidence; no invented readiness score.',
      inputSchema: schema(),
      run: () => ({
        catalog: catalog.summary(),
        scanners: catalog.scanners(),
        gates: [
          'Tenant isolation',
          'Provider integration',
          'Security review',
          'Load testing',
          'Backup and recovery',
        ],
        verified: false,
      }),
    },
    {
      name: 'get_quality_commands',
      description:
        'Return existing Saplings CLI quality and scan commands for the developer to run locally.',
      inputSchema: schema(),
      run: () => ({
        commands: [
          'sapling quality --help',
          'sapling scan --path . --format sarif',
          'sapling doctor',
        ],
        executed: false,
      }),
    },
  ];
}
