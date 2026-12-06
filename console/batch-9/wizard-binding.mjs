import {createHash} from 'node:crypto';
import {eligibleReviewedVersion} from './review-evidence.mjs';
import {untrustedPreview} from './core.mjs';

/** A release retains its original byte digest. Compare its canonical generator
 * projection separately to the exact reviewed registry plan, so JSON key order
 * does not make otherwise identical artifacts incompatible. Never approve legacy
 * evidence or a substituted registry identity. */
export function reviewedWizardBinding(entry,template,version,releasePlan){
  if(!entry||entry.id!==template||entry.version!==version||!eligibleReviewedVersion(entry))throw Error('Reviewed template approval required.');
  const {kind,...projection}=untrustedPreview(releasePlan);
  const digest=createHash('sha256').update(JSON.stringify(projection)).digest('hex');
  if(digest!==entry.digest)throw Error('Approved template must match reviewed release artifact.');
  return {templateDigest:digest,reviewSha256:entry.approvedReviewSha256};
}
