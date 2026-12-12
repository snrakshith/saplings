import {useState} from 'react';
import type {FormEvent} from 'react';
import {Button} from '@saplings/murphi-ui';
import {databaseEngines,databaseTiers,mobileFrameworks,mobilePlatforms,type DomainRequest,type RuntimeDomain,type MobileProjectProfile,type DatabaseEngine,type DatabaseTier,type MobileFramework,type MobilePlatform} from '@saplings/types/delivery';
/** Structured requests use the same canonical validator as the advanced JSON editor.
 * No local tokens, provider credentials, arbitrary API URL or legacy project ID. */
export function DomainRequestForm({domain,profile,disabled,onPlan}:{domain:RuntimeDomain;profile?:MobileProjectProfile|undefined;disabled:boolean;onPlan(plan:DomainRequest):void}){
 const [kind,setKind]=useState<'mobile'|'database'|'scheduled-job'>(domain==='flow'?'mobile':'database');
 const [engine,setEngine]=useState<DatabaseEngine>('postgres'),[releaseKind,setReleaseKind]=useState<'native'|'ota'>('native');
 function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();const data=new FormData(event.currentTarget),str=(k:string)=>String(data.get(k)??'').trim(),num=(k:string)=>Number(str(k)),name=kind==='mobile'&&profile?profile.id:str('name');
  if(kind==='mobile'){
   const base={repository:str('repository'),commit:str('commit'),platform:str('platform') as MobilePlatform,framework:str('framework') as MobileFramework,channel:str('channel'),signingRef:str('signingRef'),rolloutPercent:num('rolloutPercent'),...(str('androidApplicationId')?{androidApplicationId:str('androidApplicationId')}:{ }),...(str('iosBundleId')?{iosBundleId:str('iosBundleId')}:{ })};
   const binding=profile?{repository:profile.repository,framework:profile.framework,profileId:profile.id,...(profile.androidApplicationId?{androidApplicationId:profile.androidApplicationId}:{}),...(profile.iosBundleId?{iosBundleId:profile.iosBundleId}:{})}:{};
   onPlan({kind,name,spec:releaseKind==='ota'?{...base,...binding,releaseKind,runtimeVersion:str('runtimeVersion')}:{...base,...binding,releaseKind}});
  }else if(kind==='database'){
   const plan=str('plan') as DatabaseTier;
   onPlan({kind,name,spec:engine==='kafka'?{engine,plan,partitions:num('partitions'),replicas:num('replicas'),retentionHours:num('retentionHours')}:{engine,plan,storageGiB:num('storageGiB')}});
  }else{
   onPlan({kind,name,spec:{image:str('image'),schedule:str('schedule'),timeZone:str('timeZone'),overlap:str('overlap')==='Replace'?'Replace':'Forbid',timeoutSeconds:num('timeoutSeconds')}});
  }
 }
 return <section aria-label="Structured operation request"><h4>{domain==='flow'?'Mobile release request':'Data service request'}</h4>
 <p>Prepare a proposal in the selected Podium project, tenant and environment. Review and validate before requesting.</p>
 <form onSubmit={submit}><fieldset disabled={disabled}>
 {domain==='altair'&&<label>Request type<select value={kind} onChange={e=>setKind(e.target.value==='scheduled-job'?'scheduled-job':'database')}><option value="database">Database</option><option value="scheduled-job">Scheduled job</option></select></label>}
 <label>Resource name<input name="name" defaultValue={profile?.id??''} readOnly={!!profile} required pattern="[a-z][a-z0-9\\-]{0,39}" maxLength={40}/></label>
 {kind==='mobile'&&<>
 <label>Repository (owner/repo)<input name="repository" defaultValue={profile?.repository??''} readOnly={!!profile} required placeholder="owner/repo"/></label>
 <label>Commit SHA<input name="commit" required pattern="[a-f0-9]{40}" minLength={40} maxLength={40}/></label>
 <label>Platform<select name="platform">{mobilePlatforms.map(x=><option key={x}>{x}</option>)}</select></label>
 <label>Framework<select name="framework" defaultValue={profile?.framework??'expo'} disabled={!!profile}>{mobileFrameworks.map(x=><option key={x}>{x}</option>)}</select></label>
 <label>Release type<select value={releaseKind} onChange={e=>setReleaseKind(e.target.value==='ota'?'ota':'native')}><option value="native">Native</option><option value="ota">OTA</option></select></label>
 <label>Android application ID (optional)<input name="androidApplicationId" defaultValue={profile?.androidApplicationId??''} readOnly={!!profile} maxLength={150}/></label>
 <label>iOS bundle ID (optional)<input name="iosBundleId" defaultValue={profile?.iosBundleId??''} readOnly={!!profile} maxLength={150}/></label>
 <label>Channel<input name="channel" required defaultValue="staging"/></label>
 {releaseKind==='ota'&&<label>Runtime version<input name="runtimeVersion" required maxLength={64}/></label>}
 <label>Signing reference (not a credential)<input name="signingRef" required placeholder="secret:mobile/signing"/></label>
 <label>Requested rollout percentage<input name="rolloutPercent" type="number" min={0} max={100} defaultValue={0} required/></label>
 </>}
 {kind==='database'&&<>
 <label>Engine<select value={engine} onChange={e=>setEngine(e.target.value as DatabaseEngine)}>{databaseEngines.map(x=><option key={x}>{x}</option>)}</select></label>
 <label>Plan<select name="plan">{databaseTiers.map(x=><option key={x}>{x}</option>)}</select></label>
 {engine==='kafka'?<><label>Partitions<input name="partitions" type="number" min={1} max={12} defaultValue={3} required/></label><label>Replicas<input name="replicas" type="number" min={1} max={3} defaultValue={1} required/></label><label>Retention hours<input name="retentionHours" type="number" min={1} max={720} defaultValue={168} required/></label></>:<label>Storage GiB<input name="storageGiB" type="number" min={1} max={200} defaultValue={10} required/></label>}
 </>}
 {kind==='scheduled-job'&&<>
 <label>Digest-pinned image<input name="image" required placeholder="registry.example.org/app@sha256:…"/></label>
 <label>Five-field cron schedule<input name="schedule" required defaultValue="0 2 * * *"/></label>
 <label>Time zone<input name="timeZone" required defaultValue="Etc/UTC"/></label>
 <label>Overlap policy<select name="overlap"><option>Forbid</option><option>Replace</option></select></label>
 <label>Timeout (seconds)<input name="timeoutSeconds" type="number" min={30} max={3600} defaultValue={900} required/></label>
 </>}
 <Button type="submit">Prepare operation plan</Button>
 </fieldset></form></section>;
}
