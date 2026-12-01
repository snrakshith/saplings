import type { Catalog } from '../catalog.js';
import type { ToolDefinition } from '../types.js';
import { discoveryTools } from './discovery/index.js';
import { scaffoldingTools } from './scaffolding/index.js';
import { frontendTools } from './frontend/index.js';
import { backendTools } from './backend/index.js';
import { securityTools } from './security/index.js';
import { testingTools } from './testing/index.js';
import { infrastructureTools } from './infrastructure/index.js';
import { qualityTools } from './quality/index.js';

export function createTools(catalog: Catalog): ToolDefinition[] {
  const tools = [
    ...discoveryTools(catalog),
    ...scaffoldingTools(catalog),
    ...frontendTools(catalog),
    ...backendTools(catalog),
    ...securityTools(catalog),
    ...testingTools(catalog),
    ...infrastructureTools(catalog),
    ...qualityTools(catalog),
  ];
  if (new Set(tools.map((tool) => tool.name)).size !== tools.length)
    throw new Error('Duplicate MCP tool name');
  return tools;
}
