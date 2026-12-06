import { deploymentKey, type DeploymentRecord, type DeploymentTarget } from '@saplings/infra';
import { workloadDigest, type InfrastructureGovernanceStore } from './infrastructure-governance.js';
import type { consoleInfrastructureStore } from './infrastructure-store.js';

type History = Pick<
  ReturnType<typeof consoleInfrastructureStore>,
  'recentDeployed' | 'historyRevision'
>;
type Links = Pick<InfrastructureGovernanceStore, 'linked'>;

/** Resolve a previous successful apply to its exact approved proposal. Never use
 * an image alone or a failed operation's proposal to infer artifact ownership. */
export function deployedArtifact(
  history: History,
  links: Links,
  target: DeploymentTarget,
  record: DeploymentRecord,
) {
  const key = deploymentKey(target);
  if (deploymentKey(record.target) !== key || record.status !== 'deployed' || !record.operationId)
    return undefined;
  const prefix = key + ':';
  if (!record.operationId.startsWith(prefix)) return undefined;
  const suffix = record.operationId.slice(prefix.length),
    applyingRevision = Number(suffix);
  if (
    !/^[1-9][0-9]*$/.test(suffix) ||
    !Number.isSafeInteger(applyingRevision) ||
    applyingRevision < 3 ||
    applyingRevision >= record.revision
  )
    return undefined;
  const proposed = history.historyRevision(key, applyingRevision - 2),
    approved = history.historyRevision(key, applyingRevision - 1),
    applying = history.historyRevision(key, applyingRevision);
  const link = links.linked(target, applyingRevision - 2),
    digest = workloadDigest(record.workload);
  if (
    !proposed ||
    !approved ||
    !applying ||
    !link ||
    proposed.status !== 'proposed' ||
    approved.status !== 'approved' ||
    applying.status !== 'applying' ||
    applying.operationId !== record.operationId ||
    !approved.approvedBy ||
    approved.approvedBy === proposed.requestedBy ||
    applying.approvedBy !== approved.approvedBy ||
    record.approvedBy !== approved.approvedBy ||
    !record.lastDeployed ||
    workloadDigest(record.lastDeployed) !== digest ||
    [proposed, approved, applying].some(
      (r) =>
        deploymentKey(r.target) !== key ||
        r.bindingIdentity !== record.bindingIdentity ||
        r.requestedBy !== proposed.requestedBy ||
        workloadDigest(r.workload) !== digest,
    ) ||
    link.actor !== proposed.requestedBy ||
    link.workloadDigest !== digest ||
    link.artifact.image !== record.workload.image
  )
    return undefined;
  return {
    link,
    sourceDeploymentRevision: record.revision,
    sourceProposalRevision: proposed.revision,
  };
}
export function recoveryArtifact(
  history: History,
  links: Links,
  target: DeploymentTarget,
  current: DeploymentRecord,
  action: 'rollback' | 'remediate',
) {
  if (current.status !== 'deployed' || deploymentKey(current.target) !== deploymentKey(target))
    throw Error('Current deployed revision required');
  const desired = action === 'rollback' ? current.previousDeployed : current.workload;
  if (!desired) throw Error('No previous workload');
  const digest = workloadDigest(desired),
    before = action === 'rollback' ? current.revision - 1 : current.revision;
  if (before < 1) throw Error('No artifact history');
  for (const row of history.recentDeployed(deploymentKey(target), before)) {
    if (row.bindingIdentity !== current.bindingIdentity || workloadDigest(row.workload) !== digest)
      continue;
    // Fail closed on missing lineage for the most recent matching workload, rather than selecting an older release.
    const resolved = deployedArtifact(history, links, target, row);
    if (!resolved) throw Error('Immutable historical artifact unavailable');
    return {
      artifact: resolved.link.artifact,
      workspace: resolved.link.workspace,
      workloadDigest: digest,
      lineage: {
        action,
        sourceDeploymentRevision: resolved.sourceDeploymentRevision,
        sourceProposalRevision: resolved.sourceProposalRevision,
        parentRevision: current.revision,
      },
    };
  }
  throw Error('No matching historical artifact');
}

/** A health match alone does not establish that the deployed release was rolled back. */
export function verifiedRollbackLineage(
  history: History,
  links: Links,
  target: DeploymentTarget,
  current: DeploymentRecord,
  workspace: string,
) {
  const applied = deployedArtifact(history, links, target, current),
    lineage = applied?.link.lineage,
    key = deploymentKey(target);
  if (
    !applied ||
    !lineage ||
    lineage.action !== 'rollback' ||
    applied.link.workspace !== workspace ||
    lineage.parentRevision !== applied.sourceProposalRevision - 1 ||
    !Number.isSafeInteger(lineage.sourceDeploymentRevision) ||
    lineage.sourceDeploymentRevision < 1 ||
    lineage.sourceDeploymentRevision >= lineage.parentRevision
  )
    return false;
  const parent = history.historyRevision(key, lineage.parentRevision),
    source = history.historyRevision(key, lineage.sourceDeploymentRevision);
  if (
    !parent ||
    !source ||
    parent.status !== 'deployed' ||
    !parent.previousDeployed ||
    deploymentKey(parent.target) !== key ||
    parent.bindingIdentity !== current.bindingIdentity ||
    source.bindingIdentity !== current.bindingIdentity ||
    workloadDigest(parent.previousDeployed) !== workloadDigest(current.workload)
  )
    return false;
  const original = deployedArtifact(history, links, target, source);
  return Boolean(
    original &&
    original.sourceProposalRevision === lineage.sourceProposalRevision &&
    original.link.workspace === workspace &&
    original.link.workloadDigest === applied.link.workloadDigest &&
    original.link.artifact.releaseId === applied.link.artifact.releaseId &&
    original.link.artifact.sourceDigest === applied.link.artifact.sourceDigest &&
    original.link.artifact.image === applied.link.artifact.image,
  );
}

/** Reconstruct recovery lineage before either independent approval or dispatch.
 * A persisted proposal link cannot replace its original historical evidence. */
export function assertRecoveryLineage(
  history: History,
  links: Links,
  target: DeploymentTarget,
  proposalRevision: number,
) {
  const link = links.linked(target, proposalRevision);
  if (!link) throw Error('Missing release artifact link');
  if (!link.lineage) return;
  const lineage = link.lineage,
    key = deploymentKey(target);
  if (lineage.parentRevision !== proposalRevision - 1) throw Error('Invalid recovery parent');
  const parent = history.historyRevision(key, lineage.parentRevision);
  if (!parent) throw Error('Recovery parent history unavailable');
  const expected = recoveryArtifact(history, links, target, parent, lineage.action);
  if (
    expected.workspace !== link.workspace ||
    expected.workloadDigest !== link.workloadDigest ||
    expected.artifact.releaseId !== link.artifact.releaseId ||
    expected.artifact.sourceDigest !== link.artifact.sourceDigest ||
    expected.artifact.image !== link.artifact.image ||
    expected.lineage.sourceDeploymentRevision !== lineage.sourceDeploymentRevision ||
    expected.lineage.sourceProposalRevision !== lineage.sourceProposalRevision ||
    expected.lineage.parentRevision !== lineage.parentRevision
  )
    throw Error('Recovery artifact lineage changed');
}
