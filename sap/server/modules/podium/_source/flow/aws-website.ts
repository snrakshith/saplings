import {execFile} from 'node:child_process';
import {isAbsolute} from 'node:path';
import {createHash} from 'node:crypto';
import {object} from '../input.js';
import {validDomain} from './website-plan.js';
import type {WebsiteScope} from '../../shared/website-delivery.js';

export type WebsiteAwsBinding={scope:WebsiteScope;account:string;region:string;domain:string;zoneId:string;distributionId:string;distributionDomain:string;originDomain?:string;originId?:string;cachePolicyId?:string;originRequestPolicyId?:string};
type Binding=WebsiteAwsBinding;
type Run=(args:string[],signal:AbortSignal)=>Promise<unknown>;
export type WebsiteAwsInput={scope:WebsiteScope;domain:string;operationId:string;signal:AbortSignal};
type Input=WebsiteAwsInput;
export type WebsiteAwsAction='certificate'|'dns'|'certificate-validation'|'distribution'|'invalidation';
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
 dispatch(input:Input,kind:WebsiteAwsAction,write:()=>Promise<unknown>,fingerprint:string):Promise<unknown>;
}){
 if(!config.bindings.length||config.bindings.length>100)throw Error('Invalid AWS website bindings.');
 const map=new Map<string,Binding>(),domains=new Set<string>(),distributions=new Set<string>();
 for(const b of config.bindings){
  const k=scopeKey(b.scope)+'|'+b.domain;
  if(!/^\d{12}$/.test(b.account)||!/^[a-z]{2}(?:-[a-z]+)+-\d+$/.test(b.region)||!validDomain(b.domain)||!zone.test(b.zoneId)||!dist.test(b.distributionId)||!/^d[a-z0-9]+\.cloudfront\.net$/.test(b.distributionDomain)||map.has(k)||domains.has(b.domain)||distributions.has(b.distributionId))throw Error('Invalid or duplicate AWS website binding.');
  const originFields=[b.originDomain,b.originId,b.cachePolicyId,b.originRequestPolicyId];
  if(originFields.some(v=>v!==undefined)&&(!b.originDomain||!validDomain(b.originDomain)||!b.originId||! /^[a-zA-Z0-9_-]{1,100}$/.test(b.originId)||!b.cachePolicyId||! /^[a-f0-9-]{36}$/.test(b.cachePolicyId)||!b.originRequestPolicyId||! /^[a-f0-9-]{36}$/.test(b.originRequestPolicyId)))throw Error('Invalid dedicated origin configuration.');
  map.set(k,structuredClone(b));domains.add(b.domain);distributions.add(b.distributionId);
 }
 function fingerprint(b:Binding,action:WebsiteAwsAction,detail:unknown=null){return createHash('sha256').update(JSON.stringify([scopeKey(b.scope),b.account,b.region,b.domain,b.zoneId,b.distributionId,b.distributionDomain,b.originDomain??null,b.originId??null,b.cachePolicyId??null,b.originRequestPolicyId??null,action,detail])).digest('hex');}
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
  if(b.originDomain&&(viewer.MinimumProtocolVersion!=='TLSv1.2_2021'||defaultBehavior.ViewerProtocolPolicy!=='redirect-to-https'))throw Error('Dedicated viewer TLS policy mismatch.');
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
 async function record(b:Binding,signal:AbortSignal,name=b.domain+'.',type='A'){
  const response=object(await config.run(['route53','list-resource-record-sets','--hosted-zone-id',b.zoneId,'--start-record-name',name,'--start-record-type',type,'--max-items','1','--region',b.region],signal));
  const r=arr(response.ResourceRecordSets??[])[0];
  return r&&r.Name===name&&r.Type===type?r:null;
 }
 function expectedRecord(b:Binding){return {Name:b.domain+'.',Type:'A',AliasTarget:{HostedZoneId:'Z2FDTNDATAQYW2',DNSName:b.distributionDomain+'.',EvaluateTargetHealth:false}};}
 function sameRecord(r:Record<string,unknown>,b:Binding){
  const target=object(r.AliasTarget??{}),expected=expectedRecord(b).AliasTarget;
  return !r.SetIdentifier&&target.HostedZoneId===expected.HostedZoneId&&target.DNSName===expected.DNSName&&target.EvaluateTargetHealth===false;
 }
 async function dedicatedConfig(b:Binding,signal:AbortSignal){
  if(!b.originDomain||!b.originId||!b.cachePolicyId||!b.originRequestPolicyId)throw Error('Dedicated origin binding required.');
  const response=object(await config.run(['cloudfront','get-distribution','--id',b.distributionId,'--region',b.region],signal)),d=object(response.Distribution);
  if(d.Id!==b.distributionId||d.DomainName!==b.distributionDomain||d.ARN!=='arn:aws:cloudfront::'+b.account+':distribution/'+b.distributionId||typeof response.ETag!=='string'||! /^[A-Za-z0-9_-]{1,128}$/.test(response.ETag))throw Error('Distribution identity mismatch.');
  const c=object(d.DistributionConfig),origins=arr(object(c.Origins).Items),behavior=object(c.DefaultCacheBehavior),aliases=object(c.Aliases).Items??[];
  if(origins.length!==1||origins[0]?.Id!==b.originId||origins[0]?.DomainName!==b.originDomain||object(origins[0]?.CustomOriginConfig).OriginProtocolPolicy!=='https-only'||behavior.TargetOriginId!==b.originId||!Array.isArray(aliases)||aliases.some(v=>v!==b.domain)||aliases.length>1||Number(object(c.CacheBehaviors??{}).Quantity??0)!==0||Number(object(c.OriginGroups??{}).Quantity??0)!==0||Number(object(c.CustomErrorResponses??{}).Quantity??0)!==0||Number(object(behavior.FunctionAssociations??{}).Quantity??0)!==0||Number(object(behavior.LambdaFunctionAssociations??{}).Quantity??0)!==0||behavior.CachePolicyId!==b.cachePolicyId||behavior.OriginRequestPolicyId!==b.originRequestPolicyId||behavior.Compress===true||c.IsIPV6Enabled===true||c.Enabled!==true)throw Error('Distribution is not the dedicated reviewed IPv4 website origin.');
  const custom=object(origins[0]?.CustomOriginConfig),protocols=object(custom.OriginSslProtocols),tls=protocols.Items;
  if(custom.HTTPSPort!==443||!Array.isArray(tls)||tls.length!==1||tls[0]!=='TLSv1.2'||(origins[0]?.OriginPath??'')!=='')throw Error('Dedicated origin TLS policy mismatch.');
  const methods=object(behavior.AllowedMethods);
  if(!Array.isArray(methods.Items)||methods.Items.length!==2||!methods.Items.includes('GET')||!methods.Items.includes('HEAD'))throw Error('Origin must be read-only.');
  const cache=object(object(object(await config.run(['cloudfront','get-cache-policy','--id',b.cachePolicyId,'--region',b.region],signal)).CachePolicy).CachePolicyConfig);
  if(cache.MinTTL!==0||cache.DefaultTTL!==0||cache.MaxTTL!==0)throw Error('Mutable origin requires disabled edge caching.');
  const cacheKeys=object(cache.ParametersInCacheKeyAndForwardedToOrigin??{});
  if(object(cacheKeys.CookiesConfig??{}).CookieBehavior!=='none'||object(cacheKeys.QueryStringsConfig??{}).QueryStringBehavior!=='none'||object(cacheKeys.HeadersConfig??{}).HeaderBehavior!=='none'||cacheKeys.EnableAcceptEncodingGzip===true||cacheKeys.EnableAcceptEncodingBrotli===true)throw Error('Cache policy forwards unexpected request data.');
  const origin=object(object(object(await config.run(['cloudfront','get-origin-request-policy','--id',b.originRequestPolicyId,'--region',b.region],signal)).OriginRequestPolicy).OriginRequestPolicyConfig);
  const headers=object(origin.HeadersConfig),items=object(headers.Headers??{}).Items;
  if(headers.HeaderBehavior!=='whitelist'||!Array.isArray(items)||items.length!==1||String(items[0]).toLowerCase()!=='host'||object(origin.CookiesConfig).CookieBehavior!=='none'||object(origin.QueryStringsConfig).QueryStringBehavior!=='none')throw Error('Origin request policy must forward only viewer Host.');
  return {config:c,etag:response.ETag,deployed:d.Status==='Deployed'};
 }
 return {
  async configureDistribution(input:Input,arn:string){
   const b=await binding(input,true);
   if(!(await certificateStatus(b,arn,input.signal)).issued)throw Error('Issued certificate required.');
   const current=await dedicatedConfig(b,input.signal),c=current.config,aliases=object(c.Aliases),viewer=object(c.ViewerCertificate),behavior=object(c.DefaultCacheBehavior);
   if(Array.isArray(aliases.Items)&&aliases.Items.length===1&&aliases.Items[0]===b.domain&&viewer.ACMCertificateArn===arn&&viewer.SSLSupportMethod==='sni-only'&&viewer.MinimumProtocolVersion==='TLSv1.2_2021'&&behavior.ViewerProtocolPolicy==='redirect-to-https')return {configured:true,deployed:current.deployed};
   if(!current.deployed)return {configured:false,deployed:false};
   const next={...c,Aliases:{Quantity:1,Items:[b.domain]},ViewerCertificate:{CloudFrontDefaultCertificate:false,ACMCertificateArn:arn,SSLSupportMethod:'sni-only',MinimumProtocolVersion:'TLSv1.2_2021'},DefaultCacheBehavior:{...behavior,ViewerProtocolPolicy:'redirect-to-https'}};
   const receipt=object(await config.dispatch(input,'distribution',async()=>{
    await binding(input,true);
    if(!(await certificateStatus(b,arn,input.signal)).issued)throw Error('Certificate changed.');
    const fresh=await dedicatedConfig(b,input.signal);
    if(fresh.etag!==current.etag)throw Error('Distribution changed before dispatch.');
    return config.run(['cloudfront','update-distribution','--id',b.distributionId,'--if-match',current.etag,'--distribution-config',JSON.stringify(next),'--region',b.region],input.signal);
   },fingerprint(b,'distribution',arn)));
   if(object(receipt.Distribution).Id!==b.distributionId)throw Error('Invalid distribution update receipt.');
   return {configured:true,deployed:false};
  },
  async requestCertificate(input:Input){
   const b=await binding(input,true);
   const idempotency=createHash('sha256').update(JSON.stringify([scopeKey(b.scope),b.domain,input.operationId])).digest('hex').slice(0,32);
   const result=object(await config.dispatch(input,'certificate',async()=>{
    await binding(input,true);
    return config.run(['acm','request-certificate','--domain-name',b.domain,'--validation-method','DNS','--idempotency-token',idempotency,'--region','us-east-1','--tags','Key=managed-by,Value=podium'],input.signal);
   },fingerprint(b,'certificate')));
   const arn=String(result.CertificateArn??'');
   if(!new RegExp('^arn:aws:acm:us-east-1:'+b.account+':certificate/[a-f0-9-]{36}$').test(arn))throw Error('Invalid certificate receipt.');
   return {arn};
  },
  async certificate(input:Input,arn:string){return certificateStatus(await binding(input),arn,input.signal);},
  async createCertificateValidation(input:Input,arn:string){
   const b=await binding(input,true);await assertZone(b,input.signal);
   const status=await certificateStatus(b,arn,input.signal);
   if(status.issued)return {issued:true,existing:true};
   const records=status.validation.filter((v):v is {name:string;type:string;value:string}=>v!==null);
   if(records.length!==1)throw Error('Certificate validation record not ready.');
   const v=records[0]!;
   if(v.type!=='CNAME'||!v.name.endsWith('.'+b.domain+'.')||!/^_[a-z0-9]+\./.test(v.name)||!/^_[a-z0-9]+\.acm-validations\.aws\.$/.test(v.value))throw Error('Unsafe ACM DNS validation record.');
   const matches=(r:Record<string,unknown>)=>r.Type==='CNAME'&&!r.SetIdentifier&&Array.isArray(r.ResourceRecords)&&r.ResourceRecords.length===1&&object(r.ResourceRecords[0]).Value===v.value;
   const old=await record(b,input.signal,v.name,'CNAME');
   if(old){if(!matches(old))throw Error('Conflicting ACM record; manual review required.');return {issued:false,existing:true};}
   const receipt=await config.dispatch(input,'certificate-validation',async()=>{
    await binding(input,true);await assertZone(b,input.signal);
    if(await record(b,input.signal,v.name,'CNAME'))throw Error('ACM record changed before dispatch.');
    const current=await certificateStatus(b,arn,input.signal);
    if(!current.validation.some(r=>r?.name===v.name&&r.value===v.value&&r.type===v.type))throw Error('ACM validation changed.');
    return config.run(['route53','change-resource-record-sets','--hosted-zone-id',b.zoneId,'--change-batch',JSON.stringify({Changes:[{Action:'CREATE',ResourceRecordSet:{Name:v.name,Type:'CNAME',TTL:300,ResourceRecords:[{Value:v.value}]}}]}),'--region',b.region],input.signal);
   },fingerprint(b,'certificate-validation',[arn,v.name,v.value]));
   const change=object(object(receipt).ChangeInfo);
   if(typeof change.Id!=='string'||!/^\/change\/[A-Z0-9]+$/.test(change.Id))throw Error('Invalid ACM validation change receipt.');
   return {issued:false,existing:false,changeId:change.Id};
  },
  async verifyRouting(input:Input){
   const b=await binding(input),d=await distribution(b,input.signal),c=await certificateStatus(b,d.certificate,input.signal);
   if(b.originDomain)await dedicatedConfig(b,input.signal);
   await assertZone(b,input.signal);const r=await record(b,input.signal);
   return {distributionReady:d.deployed,certificateIssued:c.issued,httpsEnforced:true,dnsConfigured:!!r&&sameRecord(r,b)};
  },
  async createAlias(input:Input){
   const b=await binding(input,true),d=await distribution(b,input.signal);
   if(!d.deployed||!(await certificateStatus(b,d.certificate,input.signal)).issued)throw Error('HTTPS distribution not ready.');
   if(b.originDomain)await dedicatedConfig(b,input.signal);
   await assertZone(b,input.signal);
   const r=await record(b,input.signal);
   if(r){if(!sameRecord(r,b))throw Error('Existing DNS record differs; manual review required.');return {existing:true};}
   const result=await config.dispatch(input,'dns',async()=>{
    const fresh=await binding(input,true);
    if(fingerprint(fresh,'dns')!==fingerprint(b,'dns'))throw Error('DNS binding changed before dispatch.');
    const current=await distribution(fresh,input.signal);
    if(!current.deployed||current.certificate!==d.certificate||!(await certificateStatus(fresh,current.certificate,input.signal)).issued)throw Error('HTTPS distribution changed before DNS dispatch.');
    if(fresh.originDomain)await dedicatedConfig(fresh,input.signal);
    await assertZone(fresh,input.signal);
    if(await record(fresh,input.signal))throw Error('DNS record changed before dispatch.');
    if(input.signal.aborted)throw Error('Cancelled.');
    return config.run(['route53','change-resource-record-sets','--hosted-zone-id',b.zoneId,'--change-batch',JSON.stringify({Changes:[{Action:'CREATE',ResourceRecordSet:expectedRecord(b)}]}),'--region',b.region],input.signal);
   },fingerprint(b,'dns'));
   const change=object(object(result).ChangeInfo);
   if(typeof change.Id!=='string'||!/^\/change\/[A-Z0-9]+$/.test(change.Id))throw Error('Invalid DNS change receipt.');
   return {existing:false,changeId:change.Id};
  },
  async invalidationStatus(input:Input,id:string){
   const b=await binding(input);
   if(!dist.test(id))throw Error('Invalid CDN invalidation ID.');
   const i=object(object(await config.run(['cloudfront','get-invalidation','--distribution-id',b.distributionId,'--id',id,'--region',b.region],input.signal)).Invalidation);
   const expected=createHash('sha256').update(JSON.stringify([scopeKey(b.scope),b.distributionId,input.operationId])).digest('hex');
   if(i.Id!==id||object(i.InvalidationBatch).CallerReference!==expected)throw Error('Invalidation identity mismatch.');
   if(!['InProgress','Completed'].includes(String(i.Status)))throw Error('Unexpected invalidation status.');
   return {id,completed:i.Status==='Completed'};
  },
  async invalidate(input:Input){
   const b=await binding(input,true),d=await distribution(b,input.signal);
   if(!d.deployed)throw Error('Distribution not ready.');
   const caller=createHash('sha256').update(JSON.stringify([scopeKey(b.scope),b.distributionId,input.operationId])).digest('hex');
   const result=await config.dispatch(input,'invalidation',async()=>{
    await binding(input,true);await distribution(b,input.signal);
    return config.run(['cloudfront','create-invalidation','--distribution-id',b.distributionId,'--invalidation-batch',JSON.stringify({Paths:{Quantity:1,Items:['/*']},CallerReference:caller}),'--region',b.region],input.signal);
   },fingerprint(b,'invalidation',caller));
   const i=object(object(result).Invalidation);
   if(typeof i.Id!=='string'||!dist.test(i.Id))throw Error('Invalid CDN invalidation receipt.');
   return {id:i.Id,completed:i.Status==='Completed'};
  }
 };
}
