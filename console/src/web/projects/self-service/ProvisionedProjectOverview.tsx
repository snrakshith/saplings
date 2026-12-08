import {useEffect,useState} from 'react';
import {Button} from '@saplings/murphi-ui';
import type {ProvisionedProjectSummary} from '../../../project-provisioning.js';
import {type consoleApi,message} from '../../api.js';

export function ProvisionedProjectOverview({api,projectId,onOnboarding,onReadiness}:{api:ReturnType<typeof consoleApi>;projectId:string;onOnboarding:()=>void;onReadiness:()=>void}){
 const [summary,setSummary]=useState<ProvisionedProjectSummary|null>();
 const [error,setError]=useState('');
 useEffect(()=>{
  const controller=new AbortController();setSummary(undefined);setError('');
  void api<ProvisionedProjectSummary|null>('/projects/'+encodeURIComponent(projectId)+'/provisioning','GET',undefined,undefined,undefined,controller.signal)
   .then(value=>{if(!controller.signal.aborted)setSummary(value);})
   .catch(cause=>{if(!controller.signal.aborted)setError(message(cause));});
  return()=>controller.abort();
 },[api,projectId]);
 if(error)return <p role="alert">{error}</p>;
 if(!summary)return null;
 return <section className="panel" aria-label="Provisioned project overview">
  <h2>Provisioned project: {summary.name}</h2>
  {summary.description&&<p>{summary.description}</p>}
  <p>Live repository: <a href={summary.repository.url} target="_blank" rel="noreferrer">{summary.repository.url}</a></p>
  <p>Template: {summary.category} / {summary.foundation}. Team: {summary.componentId}.</p>
  <p>Commit: <code>{summary.commit}</code></p>
  <p>Source snapshot: <code>{summary.sourceCommit}</code></p>
  <p>Observed CI: {summary.ci?.status??'Not verified'}{summary.ci?' · '+new Date(summary.ci.observedAt).toLocaleString():''}. Security and deployment readiness remain unverified.</p>
  <Button type="button" onClick={onOnboarding}>Open existing application onboarding</Button>
  <Button type="button" onClick={onReadiness}>Open quality and security readiness</Button>
 </section>;
}
