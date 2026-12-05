export type RepositoryBinding = { id: string; name: string };
export type RepositoryReview = RepositoryBinding & {
  commit: string; requestedBy: string; approvedBy: string | null;
};
export type ReleaseGovernance = {
  artifactId: string | null;
  repository: RepositoryReview | null;
  provenance: { state: 'unsigned' } | { state: 'signed'; keyId: string; signature: string };
  rejection: string | null;
  supersedes: string | null;
  deprecatedBy: string | null;
};
export type ReleaseActor = { id: string; role: string };
export type ReleaseIdentity = {
  id: string; projectId: string; name: string; owner: string; version: string;
  digest: string; status: string; createdBy: string;
};

export const emptyGovernance = () : ReleaseGovernance => ({
  artifactId: null, repository: null, provenance: { state: 'unsigned' },
  rejection: null, supersedes: null, deprecatedBy: null,
});
export function validReleaseVersion(value : unknown) : value is string {
  if (typeof value !== 'string' || value.length > 64) return false;
  const m = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})(?:-([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*))?$/.exec(value);
  if (!m) return false;
  const segments = m[4]?.split('.') ?? [];
  return segments.length <= 8 && segments.every(s => !/^\d+$/.test(s) || /^(0|[1-9]\d{0,8})$/.test(s));
}
export function releaseChannel(version : string, published : boolean) {
  return !published ? 'draft' : version.includes('-') ? 'prerelease' : 'stable';
}
export function canReadRelease(release : ReleaseIdentity, actor : ReleaseActor,
  teamOwner : string | undefined, published : boolean) {
  return published || actor.role === 'admin' || actor.role === 'operator' ||
    actor.id === release.createdBy || actor.id === teamOwner;
}
export function requireTeam(owner : string | undefined) {
  if (!owner) throw Error('Release owner must be an existing project team.');
  return owner;
}
export function repositoryProposal(binding : RepositoryBinding, commit : string, actor : string) : RepositoryReview {
  if (!/^[1-9]\d{0,19}$/.test(binding.id) ||
      !/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(binding.name) ||
      binding.name.split('/').some(s=>s==='.'||s==='..') || !/^[a-f0-9]{40}$/.test(commit))
    throw Error('Invalid repository identity or commit.');
  return { id: binding.id, name: binding.name, commit, requestedBy: actor, approvedBy: null };
}
export function approveRepository(review : RepositoryReview, actor : string, teamOwner : string) {
  if (review.approvedBy || actor !== teamOwner || actor === review.requestedBy)
    throw Error('Independent team owner review required.');
  return { ...review, approvedBy: actor };
}
export function verifyArtifactId(artifactId : string | null, sha256 : string) {
  return /^[a-f0-9]{64}$/.test(sha256) && artifactId === 'sha256:' + sha256;
}
export function provenanceStatement(release : ReleaseIdentity, governance : ReleaseGovernance) {
  if (!governance.repository?.approvedBy || !governance.artifactId) throw Error('Repository and artifact required.');
  return JSON.stringify(['saplings-release-provenance-v1',release.projectId,release.id,release.name,
    release.version,release.digest,governance.repository.id,governance.repository.name,
    governance.repository.commit,governance.artifactId]);
}
export function publishChecks(g : ReleaseGovernance, teamOwner : string | undefined, artifactValid : boolean) {
  return [
    { key:'owner-team', ok:Boolean(teamOwner) },
    { key:'repository-review', ok:Boolean(teamOwner && g.repository?.approvedBy === teamOwner) },
    { key:'source-commit', ok:Boolean(g.repository && /^[a-f0-9]{40}$/.test(g.repository.commit)) },
    { key:'artifact-integrity', ok:artifactValid },
    { key:'not-rejected', ok:g.rejection === null },
  ];
}
export function rejectionReason(value : unknown) {
  if (typeof value !== 'string' || value.trim().length < 3 || value.length > 500 || /[\u0000-\u001f\u007f]/.test(value))
    throw Error('Provide a rejection reason of 3–500 characters.');
  return value.trim();
}
export function checkSupersession(current : ReleaseIdentity, previous : ReleaseIdentity) {
  if (current.id === previous.id || current.projectId !== previous.projectId ||
      current.name !== previous.name || current.owner !== previous.owner || previous.status !== 'published')
    throw Error('Superseded release must be published within the same component and team.');
}
export function checkDeprecation(current : ReleaseIdentity, replacement : ReleaseIdentity, replacementMetadata : ReleaseGovernance) {
  checkSupersession(replacement,current);
  if (replacement.status !== 'published' || replacementMetadata.supersedes !== current.id)
    throw Error('Replacement must be a published direct successor.');
}
