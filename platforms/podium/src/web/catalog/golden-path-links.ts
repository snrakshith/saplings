export type JourneyLink = {
  project: string;
  app: string;
  tenant: string;
  release: string;
  environment: string;
  view: 'release' | 'environment';
};
export function readJourneyLink(hash: string): JourneyLink | null {
  if (!hash.startsWith('#golden-path?')) return null;
  const p = new URLSearchParams(hash.slice(13));
  if ([...p.keys()].length !== 6 || new Set(p.keys()).size !== 6) return null;
  const project = p.get('project'),
    app = p.get('app'),
    tenant = p.get('tenant'),
    release = p.get('release'),
    environment = p.get('environment'),
    view = p.get('view');
  if (
    !project ||
    !app ||
    !tenant ||
    !release ||
    !environment ||
    ![project, app, tenant].every((v) => /^[a-z0-9][a-z0-9-]{0,63}$/.test(v)) ||
    !/^[A-Za-z0-9_.:-]{1,128}$/.test(release) ||
    !['development', 'staging', 'production'].includes(environment) ||
    (view !== 'release' && view !== 'environment')
  )
    return null;
  return { project, app, tenant, release, environment, view };
}
export function journeyLink(scope: JourneyLink) {
  return '#golden-path?' + new URLSearchParams(scope).toString();
}
