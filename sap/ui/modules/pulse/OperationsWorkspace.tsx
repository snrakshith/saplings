import {OperationsPanel} from '../../components/OperationsPanel.tsx';
import type {EventScope} from '../../../shared/contracts.ts';
export function OperationsWorkspace({scope}:{scope:EventScope}){const base='/pulse/operations',p=(label:string,action:string,sample:Record<string,unknown>)=>({label,path:base+'/'+action,method:'POST' as const,sample:{...scope,...sample}});return <OperationsPanel title="Experiments and monitoring" description="Manage experiment assignments, post-exposure conversions, issue tracking, release versions, metrics and write-only ingestion keys." operations={[
 {label:'Load operations',path:base+'?'+new URLSearchParams(scope as unknown as Record<string,string>),method:'GET'},
 p('Create experiment','experiment',{name:'Checkout experiment',flagKey:'checkout',goalEvent:'purchase'}),
 p('Transition experiment','transition',{id:'',revision:1,status:'running'}),
 p('Expose visitor','expose',{id:'',distinctId:'visitor-one',attributes:{}}),
 p('Experiment results','results',{id:''}),
 p('Record error','error',{id:'error-001',message:'Example error',name:'Error'}),
 p('Change issue status','issue',{id:'',revision:1,status:'resolved'}),
 p('Register release','release',{version:'v1.0.0'}),
 p('Record metric','metric',{id:'metric-001',name:'latency_ms',value:20}),
 p('Issue ingestion key','key',{name:'Website ingestion',days:30}),
 p('Revoke ingestion key','revoke',{id:''})
 ]}/>;}
