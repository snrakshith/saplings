export interface CatalogRow {
  featureId: string;
  kind: string;
  actions: string[];
  note?: string;
}
export interface CatalogRequest {
  text: string;
  page: number;
  pageSize: number;
  sort?: 'featureId' | 'kind';
  direction?: 'ascending' | 'descending';
}
export interface CatalogPage {
  rows: CatalogRow[];
  total: number;
  unfilteredTotal: number;
}
