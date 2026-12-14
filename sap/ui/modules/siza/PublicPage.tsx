import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Button, Field, Notice, Panel } from '../../components/primitives.tsx';
import { normalizeBlocks, normalizeQuestions, validAnswers, visibleQuestions } from '../../../shared/content.ts';
import { RenderBlocks } from './ContentEditor.tsx';
interface Publication { name: string; feature: string; revision: number; content: unknown;showProgressBar?:boolean;description?:string }
export default function PublicPage() {
  const { tenant, feature, id } = useParams();
  const [publication,setPublication]=useState<Publication|null>(null);
  const [answers,setAnswers]=useState<string[]>([]);
  const [error,setError]=useState('');
  const [sent,setSent]=useState(false);
  const [busy,setBusy]=useState(false);
  const path='/api/public/siza/'+[tenant,feature,id].map(x=>encodeURIComponent(x??'')).join('/');
  useEffect(()=>{
    const controller=new AbortController();
    setPublication(null);setError('');setSent(false);
    void fetch(path,{signal:controller.signal}).then(async res=>{
      if(!res.ok)throw Error('Publication unavailable');
      const item=await res.json() as Publication;
      setPublication(item);setAnswers((normalizeQuestions(item.content)??[]).map(()=>''));
    }).catch(e=>{if(!controller.signal.aborted)setError(e.message);});
    return ()=>controller.abort();
  },[path]);
  if(!publication)return <Notice error={!!error}>{error||'Loading publication…'}</Notice>;
  const questions=publication.feature==='forma'?normalizeQuestions(publication.content):null;
  const blocks=typeof publication.content==='string'?[{kind:'paragraph' as const,text:publication.content}]:normalizeBlocks(publication.content);
  const answer=(i:number,value:string)=>setAnswers(old=>{const next=old.map((x,j)=>j===i?value:x);const visible=visibleQuestions(questions??[],next);return next.map((x,j)=>visible[j]?x:'');});
  return <main className="main"><Panel title={publication.name}>
    {publication.description&&<p>{publication.description}</p>}
    {publication.feature==='forma'?questions?sent?<Notice>Response submitted.</Notice>:<form onSubmit={async e=>{
      e.preventDefault();setError('');
      if(!validAnswers(questions,answers)){setError('Please complete all required questions with valid answers.');return;}
      setBusy(true);
      try{const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({answers,revision:publication.revision})});if(!response.ok)throw Error('Submission unavailable. Reload and try again.');setSent(true);}
      catch(e){setError(e instanceof Error?e.message:'Submission failed');}finally{setBusy(false);}
    }}>{publication.showProgressBar&&<p role="status">{questions.filter((q,i)=>visibleQuestions(questions,answers)[i]&&!!answers[i]).length} of {questions.filter((q,i)=>visibleQuestions(questions,answers)[i]).length} visible questions answered</p>}{questions.map((q,i)=>{
      if(!visibleQuestions(questions,answers)[i])return null;
      const value=answers[i]??'';
      if(q.kind==='checkbox'){let selected:string[]=[];try{selected=JSON.parse(value||'[]') as string[];}catch{/* invalid selection */}return <fieldset key={i}><legend>{q.label}{q.required?' (required)':''}</legend>{q.options?.map(option=><label key={option}><input type="checkbox" checked={selected.includes(option)} onChange={e=>answer(i,JSON.stringify(e.target.checked?[...selected,option]:selected.filter(x=>x!==option)))}/>{option}</label>)}</fieldset>;}
      if(q.kind==='radio')return <fieldset key={i}><legend>{q.label}</legend>{q.options?.map(option=><label key={option}><input type="radio" name={'question-'+i} required={q.required} checked={value===option} onChange={()=>answer(i,option)}/>{option}</label>)}</fieldset>;
      return <Field key={i} label={q.label}>{q.kind==='textarea'?<textarea placeholder={q.placeholder} required={q.required} maxLength={10000} value={value} onChange={e=>answer(i,e.target.value)}/>:q.kind==='select'||q.kind==='rating'?<select required={q.required} value={value} onChange={e=>answer(i,e.target.value)}><option value="">Select</option>{(q.kind==='rating'?Array.from({length:(q.max??5)-(q.min??1)+1},(_,j)=>String((q.min??1)+j)):q.options??[]).map(option=><option key={option}>{option}</option>)}</select>:<input type={['email','number','date'].includes(q.kind)?q.kind:'text'} placeholder={q.placeholder} min={q.kind==='number'?q.min:undefined} max={q.kind==='number'?q.max:undefined} step={q.kind==='number'?q.step??'any':undefined} required={q.required} maxLength={10000} value={value} onChange={e=>answer(i,e.target.value)}/>}</Field>;
    })}<Button disabled={busy}>Submit response</Button></form>:<Notice error>Invalid form publication.</Notice>:blocks?<><RenderBlocks blocks={blocks} tenant={tenant}/><a href={path+'/html'}>Download HTML</a></>:<Notice error>Invalid publication.</Notice>}
    {error&&<Notice error>{error}</Notice>}
  </Panel></main>;
}
