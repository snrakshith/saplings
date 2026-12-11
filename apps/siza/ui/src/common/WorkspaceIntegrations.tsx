import {useState} from 'react';
const operations=[
 {id:'forms/lead',label:'Forms / Ads → CRM lead',fields:['responseId','nameQuestion','campaignId','utmSource'],note:'Requires an explicit Yes response to the configured marketing consent question. Campaign and UTM attribution are operator-supplied.'},
 {id:'crm/discovery',label:'CRM → Pre-sales discovery',fields:['opportunityId','requirements','stakeholders','qualification'],note:'Requires an opportunity in discovery, proposal or negotiation.'},
 {id:'crm/customer',label:'CRM → Support onboarding',fields:['opportunityId'],note:'Requires a won opportunity linked to a contact.'},
 {id:'hrms/member-link',label:'HRMS → LMS member link',fields:['employeeId','userId'],note:'Active employee and workspace member emails must match.'},
 {id:'hrms/training',label:'Assign LMS training',fields:['employeeId','courseId'],note:'Creates an enrollment request; instructor approval is still required.'},
 {id:'hrms/training/sync',label:'Synchronize completed training',fields:['assignmentId'],note:'Requires the current published revision and an unexpired, unrevoked certificate.'},
 {id:'forms/ticket',label:'Forms → Support ticket',fields:['responseId','nameQuestion','bodyQuestion'],note:'Maps only the chosen response fields.'},
 {id:'cms/knowledge',label:'CMS → Support knowledge draft',fields:['contentId'],note:'Uses the currently published snapshot; creates a draft for review.'},
 {id:'hrms/payroll-preview',label:'WFM → HRMS payroll preview',fields:['start','end'],note:'Only completed reconciled timesheets. ISO timestamps; no salary calculation or payment.'}
] as const;
export default function WorkspaceIntegrations(){
 const [selected,setSelected]=useState(0),[values,setValues]=useState<Record<string,string>>({}),[result,setResult]=useState<unknown>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const op=operations[selected],token=sessionStorage.getItem('sapling_token')||'';
 async function submit(receipts=false){
 setBusy(true);setError('');setResult(null);
 try{
 const read=receipts||op.id==='hrms/payroll-preview';
 const path=receipts?'receipts':op.id==='hrms/training/sync'?'hrms/training/'+encodeURIComponent(values.assignmentId??'')+'/sync':op.id==='hrms/payroll-preview'?op.id+'?'+new URLSearchParams(values):op.id;
 const response=await fetch('/business-suite/api/integrations/'+path,{method:read?'GET':'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:read?undefined:JSON.stringify(op.id==='hrms/training/sync'?{}:values)});
 const v=await response.json();if(!response.ok)throw Error(v.error??'Integration failed');setResult(v);
 }catch(e){setError(String(e));}finally{setBusy(false);}
 }
 return <main style={{padding:24,maxWidth:900}}><h1>Business integrations</h1><p>Administrator-mediated handoffs. All source and destination access is checked server-side.</p><label>Operation<select value={selected} disabled={busy} onChange={e=>{setSelected(Number(e.target.value));setValues({});setResult(null);setError('');}}>{operations.map((o,i)=><option key={o.id} value={i}>{o.label}</option>)}</select></label><p>{op.note}</p>
 <form onSubmit={e=>{e.preventDefault();void submit();}}>{op.fields.map(f=><label key={f} style={{display:'block',margin:'12px 0'}}>{f}<input required disabled={busy} style={{display:'block',width:'100%'}} value={values[f]??''} onChange={e=>setValues(v=>({...v,[f]:e.target.value}))}/></label>)}<button disabled={!token||busy}>Execute handoff / preview</button></form>
 <button disabled={!token||busy} onClick={()=>void submit(true)}>View integration receipts</button>{error&&<p role="alert">{error}</p>}{result!==null&&<pre aria-label="Integration result" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(result,null,2)}</pre>}</main>;
}
