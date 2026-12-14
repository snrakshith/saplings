import {useState} from 'react';
import type {BusinessRecord} from '../../../shared/business.ts';
import {useApi} from '../../app/api.ts';
import {Button,Field,Notice,Result} from '../../components/primitives.tsx';
interface Detail {queueId:string|null;ownerId:string;sla:{pausedAt:string|null;responseDueAt:string;resolutionDueAt:string;responseOverdue:boolean;resolutionOverdue:boolean};mergedInto:string|null;mergedSources:string[];attachments:Array<{fileId:string;name:string;size:number;internal:boolean}>;rating:unknown;messages:unknown[]}
export function SupportActions({ticket,writable,admin,refresh}:{ticket:BusinessRecord;writable:boolean;admin:boolean;refresh:()=>Promise<void>}){
 const {run,busy,error}=useApi();
 const [detail,setDetail]=useState<Detail|null>(null),[target,setTarget]=useState(''),[queue,setQueue]=useState(''),[assignee,setAssignee]=useState(''),[fileId,setFileId]=useState(''),[internal,setInternal]=useState(false),[upload,setUpload]=useState<File|null>(null),[uploadError,setUploadError]=useState(''),[score,setScore]=useState('5'),[comment,setComment]=useState('');
 const base='/siza/support/tickets/'+ticket.id,active=['open','pending'].includes(ticket.state);
 async function load(){const result=await run<Detail>(base);if(result)setDetail(result);}
 async function change(path:string,body:unknown){if(await run(base+path,body)){await load();await refresh();}}
 async function uploadFile(){
  if(!upload)return;setUploadError('');
  if(upload.size<1||upload.size>256*1024||!['text/plain','image/png','image/jpeg'].includes(upload.type)){setUploadError('Choose a TXT, PNG or JPEG file up to 256 KB.');return;}
  try{const bytes=new Uint8Array(await upload.arrayBuffer());let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);
  if(await run(base+'/attachments/upload',{filename:upload.name,mime:upload.type,contentBase64:btoa(binary),internal})){setUpload(null);await load();await refresh();}}
  catch{setUploadError('Unable to read the selected file. Choose it again.');}
 }
 async function download(id:string){
  const file=await run<{name:string;base64:string}>(base+'/attachments/'+encodeURIComponent(id));if(!file)return;
  const bytes=Uint8Array.from(atob(file.base64),x=>x.charCodeAt(0));
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));const link=document.createElement('a');link.href=url;link.download=file.name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <section aria-label={'Support actions for '+ticket.name}>
  <Button disabled={busy} onClick={()=>void load()}>Support details and SLA</Button>
  {detail&&<><p>Queue: {detail.queueId??'Unqueued'} · Owner: {detail.ownerId}</p><p>Response due: {new Date(detail.sla.responseDueAt).toLocaleString()} {detail.sla.responseOverdue?'— overdue':''}</p><p>Resolution due: {new Date(detail.sla.resolutionDueAt).toLocaleString()} {detail.sla.resolutionOverdue?'— overdue':''}</p>
   {detail.sla.pausedAt&&<p>SLA paused</p>}
   {detail.mergedInto&&<p>Merged into {detail.mergedInto}</p>}
   {detail.mergedSources.length>0&&<p>Linked source tickets: {detail.mergedSources.join(', ')}</p>}
   {detail.attachments.map(file=><div key={file.fileId}>{file.name} ({file.size} bytes) {file.internal?'— internal':''} <Button disabled={busy} onClick={()=>void download(file.fileId)}>Download attachment</Button></div>)}
   <Result value={detail.rating}/><Result value={detail.messages}/>
   {writable&&active&&<><Button disabled={busy} onClick={()=>void change('/sla/'+(detail.sla.pausedAt?'resume':'pause'),{})}>{detail.sla.pausedAt?'Resume SLA':'Pause SLA'}</Button>
    <Field label="Vaulta attachment ID"><input value={fileId} onChange={e=>setFileId(e.target.value)}/></Field><Field label="Internal attachment"><input type="checkbox" checked={internal} onChange={e=>setInternal(e.target.checked)}/></Field><Button disabled={busy||!fileId.trim()} onClick={()=>void change('/attachments',{fileId,internal})}>Link attachment</Button>
    <Field label="Upload support attachment"><input type="file" accept=".txt,.png,.jpg,.jpeg,text/plain,image/png,image/jpeg" onChange={e=>{setUpload(e.target.files?.[0]??null);setUploadError('');}}/></Field><Button disabled={busy||!upload} onClick={()=>void uploadFile()}>Upload validated attachment</Button>{uploadError&&<Notice error>{uploadError}</Notice>}
    {admin&&<><Field label="Destination queue ID (empty removes queue)"><input value={queue} onChange={e=>setQueue(e.target.value)}/></Field><Button disabled={busy} onClick={()=>void change('/queue',{queueId:queue||null,revision:ticket.revision})}>Move ticket to queue</Button><Field label="Assignee member ID"><input value={assignee} onChange={e=>setAssignee(e.target.value)}/></Field><Button disabled={busy||!assignee.trim()} onClick={()=>void change('/assign',{userId:assignee,revision:ticket.revision})}>Assign ticket</Button></>}
   </>}
   {admin&&writable&&ticket.state!=='closed'&&<><Field label="Merge target ticket ID"><input value={target} onChange={e=>setTarget(e.target.value)}/></Field><Button disabled={busy||!target.trim()||target===ticket.id} onClick={()=>{if(window.confirm('Close this source ticket and link it to the target?'))void change('/merge',{targetId:target});}}>Merge ticket</Button></>}
   {writable&&['resolved','closed'].includes(ticket.state)&&!detail.rating&&!detail.mergedInto&&<><Field label="Recorded satisfaction score (1–5)"><input type="number" min={1} max={5} value={score} onChange={e=>setScore(e.target.value)}/></Field><Field label="Recorded feedback"><textarea value={comment} onChange={e=>setComment(e.target.value)}/></Field><Button disabled={busy||!Number.isInteger(Number(score))||Number(score)<1||Number(score)>5} onClick={()=>void change('/rating',{score:Number(score),comment})}>Record customer feedback (staff entry)</Button></>}
  </>}{error&&<Notice error>{error}</Notice>}
 </section>;
}
