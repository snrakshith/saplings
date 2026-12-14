import type {WebsiteAwsInput} from './aws-website.js';
import type {createAwsWebsiteProvider} from './aws-website.js';
type Provider=ReturnType<typeof createAwsWebsiteProvider>;
/** Single bounded, resumable pass. The operation ID is fixed by the reviewed host plan.
 * No automatic new operation ID on uncertainty. Distribution, policies and origin are pre-provisioned. */
export async function activateWebsiteDomain(provider:Provider,input:WebsiteAwsInput,existingCertificate?:string){
 if(input.signal.aborted)throw Error('Cancelled.');
 const arn=existingCertificate??(await provider.requestCertificate(input)).arn;
 const status=await provider.certificate(input,arn);
 if(!status.issued){
  if(status.validation.some(Boolean))await provider.createCertificateValidation(input,arn);
  return {status:'certificate-pending' as const};
 }
 const configured=await provider.configureDistribution(input,arn);
 if(!configured.configured||!configured.deployed)return {status:'distribution-pending' as const};
 const routing=await provider.verifyRouting(input);
 if(!routing.distributionReady||!routing.certificateIssued||!routing.httpsEnforced)return {status:'distribution-pending' as const};
 if(!routing.dnsConfigured){await provider.createAlias(input);return {status:'dns-pending' as const};}
 return {status:'configured' as const};
}
export async function invalidateWebsiteDomain(provider:Provider,input:WebsiteAwsInput){
 const routing=await provider.verifyRouting(input);
 if(!routing.distributionReady||!routing.certificateIssued||!routing.httpsEnforced||!routing.dnsConfigured)throw Error('Website domain is not configured.');
 const receipt=await provider.invalidate(input);
 return provider.invalidationStatus(input,receipt.id);
}
