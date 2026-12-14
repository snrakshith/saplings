declare module 'virtual:saplings-console-catalog' {
  interface CatalogEntry {
    id: string;
    name: string;
    category: string;
    status: string;
    details: { label: string; value: string }[];
  }

  interface CatalogGroup {
    id: string;
    title: string;
    entries: CatalogEntry[];
  }

  const catalog: {
    schemaVersion: number;
    baselineCommit: string;
    candidateSourceHash: string;
    historicalResult: string;
    historicalPackageCount: number;
    orphanedPackages: string[];
    groups: CatalogGroup[];
    packageDocs: {
      name: string;
      path: string;
      version: string;
      content: string;
      truncated: boolean;
    }[];
    adapterSetups: import('./adapter-plan.js').AdapterSetup[];
  };

  export default catalog;
}

declare module 'virtual:saplings-console-scaffolds' {
  const plans: {
    id: string;
    plan: { files: { path: string; content: string }[]; commands: string[]; notes: string[] };
  }[];
  export default plans;
}

declare module 'virtual:saplings-console-infrastructure' {
  const plans: {
    id: string;
    description: string;
    plan: { files: { path: string; content: string }[]; commands: string[]; notes: string[] };
  }[];
  export default plans;
}

declare module 'virtual:saplings-console-icons' {
  const registry: {
    version: string;
    icons: Record<
      | 'check'
      | 'info'
      | 'triangle-exclamation-point'
      | 'activity'
      | 'alarm-clock'
      | 'settings'
      | 'shield'
      | 'search',
      readonly (readonly [string, Readonly<Record<string, string | number>>])[]
    >;
  };
  export default registry;
}
