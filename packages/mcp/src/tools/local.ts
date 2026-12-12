import type { GenerationPlan, ToolDefinition } from '../types.js';
import { schema, string, text } from '../validation/index.js';
import {
  createIsolatedHostOperation,
  type IsolatedHostOptions,
} from '../isolated-host-operation.js';

export interface LocalOptions {
  /** Explicit host-bound read-only delivery operations. Agent cannot choose origin, credentials or scope. */
  readDeliveryDashboard?: (signal?: AbortSignal) => Promise<unknown>;
  readDeliveryInventory?: (signal?: AbortSignal) => Promise<unknown>;
  /** Host-only process-isolated alternative to in-process executing callbacks. */
  isolatedHost?: {
    scanWorkspace?: IsolatedHostOptions;
    runQualityChecks?: IsolatedHostOptions;
    plugins?: Readonly<Record<string, IsolatedHostOptions>>;
  };
  scanWorkspace?: (signal?: AbortSignal) => Promise<unknown>;
  runQualityChecks?: (signal?: AbortSignal) => Promise<unknown>;
  /** Trusted host-selected templates; never loaded from agent-supplied paths. */
  organizationTemplates?: Readonly<Record<string, GenerationPlan>>;
  /** Trusted application-installed plugins, e.g. wrappers around the Saplings plugin registry. */
  plugins?: Readonly<Record<string, (input: unknown, signal?: AbortSignal) => Promise<unknown>>>;
}

export function createLocalTools(options: LocalOptions): ToolDefinition[] {
  const tools: ToolDefinition[] = [];
  const isolated = options.isolatedHost;
  if (
    (isolated?.scanWorkspace && options.scanWorkspace) ||
    (isolated?.runQualityChecks && options.runQualityChecks)
  )
    throw Error('Duplicate host operation configuration');
  const scan = isolated?.scanWorkspace
    ? createIsolatedHostOperation(isolated.scanWorkspace)
    : undefined;
  const quality = isolated?.runQualityChecks
    ? createIsolatedHostOperation(isolated.runQualityChecks)
    : undefined;
  function register(
    name: string,
    description: string,
    operation: ((signal?: AbortSignal) => Promise<unknown>) | undefined,
  ) {
    if (!operation) return;
    let running = false;
    tools.push({
      name,
      description,
      inputSchema: schema(),
      async run(_args, signal) {
        if (running) throw new Error('Operation already running');
        running = true;
        try {
          return await operation!(signal);
        } finally {
          running = false;
        }
      },
    });
  }
  register(
    'scan_security',
    'Run a bounded source scan of the host-selected local workspace.',
    scan ? (signal) => scan(null, signal) : options.scanWorkspace,
  );
  register(
    'run_quality_checks',
    'Run the quality checks explicitly selected by the local host.',
    quality ? (signal) => quality(null, signal) : options.runQualityChecks,
  );
  register(
    'read_delivery_dashboard',
    'Read the host-selected Podium delivery journal dashboard; not live cloud health.',
    options.readDeliveryDashboard,
  );
  register(
    'read_delivery_inventory',
    'Read the first page of host-selected Podium delivery operations; not live resource inventory.',
    options.readDeliveryInventory,
  );
  if (options.organizationTemplates) {
    const templates = new Map(Object.entries(options.organizationTemplates));
    tools.push({
      name: 'get_organization_template',
      description: 'Return a trusted host-registered template preview; does not write files.',
      inputSchema: schema({ name: text(128) }, ['name']),
      run(args) {
        const plan = templates.get(string(args, 'name', 128));
        if (!plan) throw new Error('Unknown template');
        return plan;
      },
    });
  }
  if (options.plugins || isolated?.plugins) {
    const plugins = new Map(Object.entries(options.plugins ?? {}));
    for (const [name, config] of Object.entries(isolated?.plugins ?? {})) {
      if (plugins.has(name)) throw Error('Duplicate host plugin configuration');
      plugins.set(name, createIsolatedHostOperation(config));
    }
    let active = false;
    tools.push({
      name: 'invoke_host_plugin',
      description: 'Invoke a trusted, host-authorized plugin; no dynamic loading.',
      inputSchema: schema({ name: text(128), input: text(24000) }, ['name', 'input']),
      async run(args, signal) {
        const plugin = plugins.get(string(args, 'name', 128));
        if (!plugin || active) throw new Error('Plugin unavailable');
        active = true;
        try {
          return await plugin(JSON.parse(string(args, 'input', 24000)), signal);
        } finally {
          active = false;
        }
      },
    });
  }
  return tools;
}

export function toolAnnotations(name: string) {
  const executing = ['scan_security', 'run_quality_checks', 'invoke_host_plugin'].includes(name);
  return {
    readOnlyHint: !executing,
    destructiveHint: executing,
    openWorldHint:
      executing || name === 'read_delivery_dashboard' || name === 'read_delivery_inventory',
  };
}
