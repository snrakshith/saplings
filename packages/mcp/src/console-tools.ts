import { createCatalog, loadSnapshot } from './catalog.js';
import { discoveryTools } from './tools/discovery/index.js';
import { scaffoldingTools } from './tools/scaffolding/index.js';
import { validateArguments } from './validation/index.js';
import type { PackageSnapshot } from './types.js';

const permitted = new Set([
  'list_scaffolds',
  'list_category_templates',
  'create_application',
  'create_category_application',
  'search_capabilities',
  'search_reference',
  'prepare_developer_guidance',
  'get_package_api',
  'get_package_contract',
  'get_adapter_contract',
  'recommend_adapter_stack',
]);

/** Read-only canonical MCP tools for an authenticated management host. No local tools or writes. */
export function createConsoleToolRunner(snapshot: PackageSnapshot = loadSnapshot()) {
  const catalog = createCatalog(snapshot);
  const tools = new Map(
    [...discoveryTools(catalog), ...scaffoldingTools(catalog)]
      .filter((tool) => permitted.has(tool.name))
      .map((tool) => [tool.name, tool]),
  );
  return async (name: string, input: unknown) => {
    const tool = tools.get(name);
    if (!tool) throw Error('Console tool is not allowed');
    const result = await tool.run(validateArguments(input, tool.inputSchema));
    const output = JSON.stringify(result);
    if (!output || Buffer.byteLength(output) > 2 * 1024 * 1024)
      throw Error('Console tool output exceeds the limit');
    return result;
  };
}
