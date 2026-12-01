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
  };

  export default catalog;
}
