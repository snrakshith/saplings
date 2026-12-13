export type AdapterSetup = {
  id: string;
  package: string;
  entry: string;
  version: string;
  symbol: string;
  kind: string;
  hostDependencies: string[];
  requiredBindings: string[];
};

export function adapterPlan(
  setup: AdapterSetup,
  environment: string,
  bindings: Record<string, string>,
) {
  if (!['development', 'staging', 'production', 'test'].includes(environment))
    throw new Error('Select a valid environment.');
  if (!bindings || typeof bindings !== 'object' || Array.isArray(bindings))
    throw new Error('Expected an object of binding references.');
  if (Object.keys(bindings).some((key) => !setup.requiredBindings.includes(key)))
    throw new Error('Unknown binding.');
  for (const key of setup.requiredBindings) {
    if (
      !Object.hasOwn(bindings, key) ||
      typeof bindings[key] !== 'string' ||
      !/^(?:env:[A-Z_][A-Z0-9_]{0,79}|host:[a-zA-Z_][a-zA-Z0-9_.-]{0,79})$/.test(bindings[key])
    )
      throw new Error('Use an env:VARIABLE or host:binding reference for ' + key + '.');
  }
  return {
    schemaVersion: 1,
    status: 'draft-host-wiring-required',
    environment,
    adapter: setup.id,
    import: {
      package: setup.package,
      entry: setup.entry,
      version: setup.version,
      symbol: setup.symbol,
      kind: setup.kind,
    },
    hostDependencies: setup.hostDependencies,
    bindings: Object.fromEntries(setup.requiredBindings.map((key) => [key, bindings[key]])),
    verified: false,
  };
}
