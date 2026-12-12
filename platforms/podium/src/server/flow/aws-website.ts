import {execFile} from 'node:child_process';
import {isAbsolute} from 'node:path';
import {createHash} from 'node:crypto';
import {object} from '../input.js';
import {validDomain} from './website-plan.js';
import type {WebsiteScope} from '../../shared/website-delivery.js';

type Binding={scope:WebsiteScope;account:string;region:string;domain:string;zoneId:string;distributionId:string;distributionDomain:string};
type Run=(args:string[],signal:AbortSignal)=>Promise<unknown>;
type Input={scope:WebsiteScope;domain:string;operationId:string;signal:AbortSignal};
const scopeKey=(s:WebsiteScope)=>JSON.stringify([s.projectId,s.tenantId,s.environment]);
const zone=/^Z[A-Z0-9]{5,31}$/;
const dist=/^[A-Z0-9]{8,32}$/;
const token=/^[a-zA-Z0-9_-]{16,100}$/;
const arr=(v:unknown):Record<string,unknown>[]=>{if(!Array.isArray(v)||v.length>1000)throw Error('Invalid AWS result.');return v.map(object);};
export function awsWebsiteRunner(binary:string):Run{
 if(!isAbsolute(binary))throw Error('Absolute AWS CLI path required.');
 return (args,signal)=>new Promise((resolve,reject)=>{
  execFile(binary,[...args,'--output','json','--no-cli-pager','--no-cli-auto-prompt','--cli-connect-timeout','3','--cli-read-timeout','10'],{signal,timeout:20000,maxBuffer:2*1024*1024,env:{...process.env,AWS_PAGER:'',AWS_MAX_ATTEMPTS:'1'}},(error,stdout)=>{
   if(error)return reject(Error('Website AWS operation failed.'));
   try{resolve(JSON.parse(stdout));}catch{reject(Error('Invalid AWS response.'));}
  });
 });
}
/** Only prebound account, distribution and public hosted zone are accepted. The host must
 * journal dispatch, enforce independent authorization and revalidate domain ownership.
 * No automatic overwrite of an unrelated DNS record, distribution or certificate. */
export function createAwsWebsiteProvider(config:{
 bindings:readonly Binding[];run:Run;
 authorize(input:Input):Promise<boolean>;
 verifyOwnership(scope:WebsiteScope,domain:string):Promise<boolean>;
 dispatch(input:Input,kind:'certificate'|'dns'|'invalidation',write:()=>Promise<unknown>):Promise<unknown>;
}){
 if(!config.bindings.length||config.bindings.length>100)throw Error('Invalid AWS website bindings.');
 const map=new Map<string,Binding>(),domains=new Set<string>(),distributions=new Set<string>();
 for(const b of config.bindings){
  const k=scopeKey(b.scope)+'|'+b.domain;
  if(!/^\d{12}$/.test(b.account)||!/^[a-z]{2}(?:-[a-z]+)+-\d+$/.test(b.region)||!validDomain(b.domain)||!zone.test(b.zoneId)||!dist.test(b.distributionId)||!/^d[a-z0-9]+\.cloudfront\.net$/.test(b.distributionDomain)||map.has(k)||domains.has(b.domain)||distributions.has(b.distributionId))throw Error('Invalid or duplicate AWS website binding.');
  map.set(k,structuredClone(b));domains.add(b.domain);distributions.add(b.distributionId);
 }
 async function binding(input:Input,write=false){
  const b=map.get(scopeKey(input.scope)+'|'+input.domain);
  if(!b||!token.test(input.operationId)||input.signal.aborted||!await config.authorize(input))throw Error('Website AWS binding denied.');
  const caller=object(await config.run(['sts','get-caller-identity','--region',b.region],input.signal));
  if(caller.Account!==b.account)throw Error('AWS account mismatch.');
  if(write&&!await config.verifyOwnership(input.scope,b.domain))throw Error('Current DNS ownership required.');
  return b;
 }
 async function distribution(b:Binding,signal:AbortSignal){
  const data=object(await config.run(['cloudfront','get-distribution','--id',b.distributionId,'--region',b.region],signal)),d=object(data.Distribution),c=object(d.DistributionConfig);
  if(d.Id!==b.distributionId||d.DomainName!==b.distributionDomain||d.ARN!=='arn:aws:cloudfront::'+b.account+':distribution/'+b.distributionId)throw Error('Distribution identity mismatch.');
  const aliases=object(c.Aliases),items=aliases.Items??[];
  if(!Array.isArray(items)||!items.includes(b.domain)||items.length!==1||c.Enabled!==true)throw Error('Distribution not dedicated to bound hostname.');
  const defaultBehavior=object(c.DefaultCacheBehavior),extra=object(c.CacheBehaviors??{}).Items??[];
  const behaviors=[defaultBehavior,...arr(extra)];
  if(behaviors.some(x=>!['redirect-to-https','https-only'].includes(String(x.ViewerProtocolPolicy))))throw Error('HTTPS policy not enforced.');
  const viewer=object(c.ViewerCertificate);
  const certificate=String(viewer.ACMCertificateArn??'');
  if(!certificate.startsWith('arn:aws:acm:us-east-1:'+b.account+':certificate/')||viewer.SSLSupportMethod!=='sni-only')throw Error('Bound ACM certificate required.');
  return {deployed:d.Status==='Deployed',certificate};
 }
 async function certificateStatus(b:Binding,arn:string,signal:AbortSignal){
  if(!new RegExp('^arn:aws:acm:us-east-1:'+b.account+':certificate/[a-f0-9-]{36}$').test(arn))throw Error('Certificate outside account.');
  const c=object(object(await config.run(['acm','describe-certificate','--certificate-arn',arn,'--region','us-east-1'],signal)).Certificate);
  if(c.CertificateArn!==arn||c.DomainName!==b.domain||!Array.isArray(c.SubjectAlternativeNames)||c.SubjectAlternativeNames.length!==1||c.SubjectAlternativeNames[0]!==b.domain)throw Error('Certificate identity mismatch.');
  return {issued:c.Status==='ISSUED',validation:arr(c.DomainValidationOptions??[]).filter(x=>x.DomainName===b.domain).map(x=>{const r=x.ResourceRecord?object(x.ResourceRecord):null;return r?{name:String(r.Name),type:String(r.Type),value:String(r.Value)}:null;}).filter(Boolean)};
 }
 async function assertZone(b:Binding,signal:AbortSignal){
  const data=object(await config.run(['route53','get-hosted-zone','--id',b.zoneId,'--region',b.region],signal)),z=object(data.HostedZone),name=String(z.Name).replace(/\.$/,'');
  if(z.Id!=='/hostedzone/'+b.zoneId||object(z.Config).PrivateZone!==false||!validDomain(name)||(b.domain!==name&&!b.domain.endsWith('.'+name)))throw Error('Hosted zone outside approved domain.');
 }
 async function record(b:Binding,signal:AbortSignal){
  const response=object(await config.run(['route53','list-resource-record-sets','--hosted-zone-id',b.zoneId,'--start-record-name',b.domain+'.','--start-record-type','A','--max-items','1','--region',b.region],signal));
  const r=arr(response.ResourceRecordSets??[])[0];
  return r&&r.Name===b.domain+'.'&&r.Type==='A'?r:null;
 }
 function expectedRecord(b:Binding){return {Name:b.domain+'.',Type:'A',AliasTarget:{HostedZoneId:'Z2FDTNDATAQYW2',DNSName:b.distributionDomain+'.',EvaluateTargetHealth:false}};}
 function sameRecord(r:Record<string,unknown>,b:Binding){
  const target=object(r.AliasTarget??{}),expected=expectedRecord(b).AliasTarget;
  return !r.SetIdentifier&&target.HostedZoneId===expected.HostedZoneId&&target.DNSName===expected.DNSName&&target.EvaluateTargetHealth===false;
 }
 return {
  async requestCertificate(input:Input){
   const b=await binding(input,true);
   const idempotency=createHash('sha256').update(JSON.stringify([scopeKey(b.scope),b.domain,input.operationId])).digest('hex').slice(0,32);
   const result=object(await config.dispatch(input,'certificate',async()=>{
    await binding(input,true);
    return config.run(['acm','request-certificate','--domain-name',b.domain,'--validation-method','DNS','--idempotency-token',idempotency,'--region','us-east-1','--tags','Key=managed-by,Value=podium'],input.signal);
   }));
   const arn=String(result.CertificateArn??'');
   if(!new RegExp('^arn:aws:acm:us-east-1:'+b.account+':certificate/[a-f0-9-]{36}$').test(arn))throw Error('Invalid certificate receipt.');
   return {arn};
  },
  async certificate(input:Input,arn:string){return certificateStatus(await binding(input),arn,input.signal);},
  async verifyRouting(input:Input){
   const b=await binding(input),d=await distribution(b,input.signal),c=await certificateStatus(b,d.certificate,input.signal);
   await assertZone(b,input.signal);const r=await record(b,input.signal);
   return {distributionReady:d.deployed,certificateIssued:c.issued,httpsEnforced:true,dnsConfigured:!!r&&sameRecord(r,b)};
  },
  async createAlias(input:Input){
   const b=await binding(input,true),d=await distribution(b,input.signal);
   if(!d.deployed||!(await certificateStatus(b,d.certificate,input.signal)).issued)throw Error('HTTPS distribution not ready.');
   await assertZone(b,input.signal);
   const r=await record(b,input.signal);
   if(r){if(!sameRecord(r,b))throw Error('Existing DNS record differs; manual review required.');return {existing:true};}
   const result=await config.dispatch(input,'dns',async()=>{
    await binding(input,true);await assertZone(b,input.signal);
    if(await record(b,input.signal))throw Error('DNS record changed before dispatch.');
    return config.run(['route53','change-resource-record-sets','--hosted-zone-id',b.zoneId,'--change-batch',JSON.stringify({Changes:[{Action:'CREATE',ResourceRecordSet:expectedRecord(b)}]}),'--region',b.region],input.signal);
   });
   const change=object(object(result).ChangeInfo);
   if(typeof change.Id!=='string'||!/^\/change\/[A-Z0-9]+$/.test(change.Id))throw Error('Invalid DNS change receipt.');
   return {existing:false,changeId:change.Id};
  },
  async invalidate(input:Input){
   const b=await binding(input,true),d=await distribution(b,input.signal);
   if(!d.deployed)throw Error('Distribution not ready.');
   const caller=createHash('sha256').update(JSON.stringify([scopeKey(b.scope),b.distributionId,input.operationId])).digest('hex');
   const result=await config.dispatch(input,'invalidation',async()=>{
    await binding(input,true);await distribution(b,input.signal);
    return config.run(['cloudfront','create-invalidation','--distribution-id',b.distributionId,'--invalidation-batch',JSON.stringify({Paths:{Quantity:1,Items:['/*']},CallerReference:caller}),'--region',b.region],input.signal);
   });
   const i=object(object(result).Invalidation);
   if(typeof i.Id!=='string'||!dist.test(i.Id))throw Error('Invalid CDN invalidation receipt.');
   return {id:i.Id,completed:i.Status==='Completed'};
  }
 };
}
