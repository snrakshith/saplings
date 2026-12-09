export type DirectorySearchKind = 'project' | 'tenant' | 'team' | 'component' | 'application';

export interface DirectorySearchResult {
  kind: DirectorySearchKind;
  projectId: string;
  projectName: string;
  id: string;
  name: string;
  detail?: string;
}

export interface DirectorySearchPage {
  items: DirectorySearchResult[];
  next: string | null;
}
