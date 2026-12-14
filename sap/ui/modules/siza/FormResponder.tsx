import {useState} from 'react';
import {normalizeQuestions,visibleQuestions,validAnswers} from '../../../shared/content.ts';
import type {SizaRecord} from '../../../shared/siza.ts';
import {useApi} from '../../app/api.ts';
import {Button,Field,Notice,Panel} from '../../components/primitives.tsx';
export function FormResponder({record}:{record:SizaRecord}){
 const questions=normalizeQuestions(record.data.questions)??[],{run,busy,error}=useApi(),[answers,setAnswers]=useState<string[]>(()=>questions.map(()=>'')),[sent,setSent]=useState(false);
 const visible=visibleQuestions(questions,answers);
 const set=(index:number,value:string)=>setAnswers(old=>{const next=old.map((x,i)=>i===index?value:x);const show=visibleQuestions(questions,next);return next.map((x,i)=>show[i]?x:'');});
 if(!questions.length)return <Notice error>Invalid form schema.</Notice>;
 if(sent)return <Notice>Response submitted.</Notice>;
 return <Panel title={'Respond to '+record.name}>{typeof record.data.description==='string'&&<p>{record.data.description}</p>}<form onSubmit={async e=>{e.preventDefault();if(validAnswers(questions,answers)&&await run('/siza/features/forma/'+record.id+'/submit',{revision:record.revision,answers}))setSent(true);}}>
 {record.data.showProgressBar===true&&<p role="status">{questions.filter((_,i)=>visible[i]&&!!answers[i]).length} of {visible.filter(Boolean).length} answered</p>}
 {questions.map((q,i)=>{if(!visible[i])return null;const value=answers[i]??'';
 let control;
 if(q.kind==='checkbox'||q.kind==='radio'){const selected=q.kind==='checkbox'?(JSON.parse(value||'[]') as string[]):[];control=<fieldset><legend>{q.label}{q.required?' (required)':''}</legend>{q.options?.map(option=><label key={option}><input type={q.kind} name={record.id+'-'+i} checked={q.kind==='radio'?value===option:selected.includes(option)} onChange={e=>set(i,q.kind==='radio'?option:JSON.stringify(e.target.checked?[...selected,option]:selected.filter(x=>x!==option)))}/>{option}</label>)}</fieldset>;}
 else control=<Field label={q.label+(q.required?' (required)':'')}>{q.kind==='textarea'?<textarea maxLength={10000} value={value} placeholder={q.placeholder} onChange={e=>set(i,e.target.value)}/>:q.kind==='select'||q.kind==='rating'?<select value={value} onChange={e=>set(i,e.target.value)}><option value="">Choose</option>{(q.kind==='rating'?Array.from({length:(q.max??5)-(q.min??1)+1},(_,j)=>String(j+(q.min??1))):q.options??[]).map(x=><option key={x}>{x}</option>)}</select>:<input type={['email','number','date'].includes(q.kind)?q.kind:'text'} value={value} placeholder={q.placeholder} maxLength={10000} min={q.min} max={q.max} step={q.kind==='number'?q.step??'any':undefined} onChange={e=>set(i,e.target.value)}/>}</Field>;
 return <div key={q.id??i}>{q.section&&(i===0||questions[i-1].section!==q.section)&&<h3>{q.section}</h3>}{q.description&&<p>{q.description}</p>}{control}</div>;})}
 <Button disabled={busy||!validAnswers(questions,answers)}>Submit authenticated response</Button>{error&&<Notice error>{error}</Notice>}</form></Panel>;
}
