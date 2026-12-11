import {useEffect,useState,useRef} from 'react';
import {CourseApi,LearningApi} from '../../lib/api.js';
import {MediaPreview} from '../courses/MediaPreview.jsx';
const button='rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50';
export default function LearningPanel({course,onChanged}){
 const [state,setState]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[answers,setAnswers]=useState({}),[selected,setSelected]=useState('');
 const attemptId=useRef(null);
 const id=course._id;
 const enrolled=course.enrolled===true;
 useEffect(()=>{const controller=new AbortController();setState(null);setError('');setAnswers({});setSelected('');attemptId.current=null;
  if(enrolled)LearningApi.state(id,{signal:controller.signal}).then(v=>{if(!controller.signal.aborted){setState(v);setSelected(v.resume??'');}}).catch(e=>{if(!controller.signal.aborted)setError(e.message);});
  return ()=>controller.abort();
 },[id,enrolled,course.contentRevision]);
 async function act(fn){setBusy(true);setError('');try{await fn();}catch(e){setError(e.message);}finally{setBusy(false);}}
 const lessons=(course.chapters??[]).flatMap(c=>c.sections??[]).filter(s=>s.status==='published');
 const lesson=lessons.find(x=>x._id===selected);
 const changeLesson=(lessonId,action)=>act(async()=>{setState(await LearningApi.action(id,lessonId,action));setSelected(lessonId);});
 const submit=()=>act(async()=>{attemptId.current??=crypto.randomUUID();const result=await LearningApi.attempt(id,state.assessment.questions.map((_,i)=>answers[i]),attemptId.current);setState(result);attemptId.current=null;setAnswers({});});
 return <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 text-slate-900" aria-label="Learning workspace">
  <h2 className="text-xl font-semibold">Learning workspace</h2>
  {error&&<p role="alert" className="text-rose-700">{error}</p>}
  {!enrolled?<><p>{course.enrollmentPending?'Enrollment approval requested.':course.enrollmentMode==='approval'||course.price>0?'Request access from an instructor. No payment is collected here.':'Enroll to unlock the learning content.'}</p><button className={button} disabled={busy||course.enrollmentPending||course.status!=='published'} onClick={()=>void act(async()=>{await CourseApi.enroll(id,{});onChanged();})}>{course.enrollmentPending?'Approval pending':'Enroll / request access'}</button></>:!state?<p role="status">Loading your learning progress…</p>:<>
   <div><label htmlFor="learning-progress">Course completion: {state.percent}%</label><progress id="learning-progress" max="100" value={state.percent} className="w-full"/></div>
   <div className="space-y-2">{lessons.map(s=><div className="flex flex-wrap items-center gap-2" key={s._id}><button className={button} disabled={busy} onClick={()=>changeLesson(s._id,'resume')}>{s.title}{state.completed.includes(s._id)?' · completed':''}</button><button className={button} disabled={busy} onClick={()=>changeLesson(s._id,state.bookmarks.includes(s._id)?'unbookmark':'bookmark')}>{state.bookmarks.includes(s._id)?'Remove bookmark':'Bookmark'}</button></div>)}</div>
   {lesson&&<div className="rounded border p-3"><h3>{lesson.title}</h3>{lesson.video&&<MediaPreview url={lesson.video} type="video"/>}{lesson.pdf&&<MediaPreview url={lesson.pdf} type="pdf"/>}<button className={button} disabled={busy||state.completed.includes(lesson._id)} onClick={()=>changeLesson(lesson._id,'complete')}>Mark lesson complete</button></div>}
   {state.assessment&&<form onSubmit={e=>{e.preventDefault();void submit();}} className="space-y-3"><h3 className="font-semibold">{state.assessment.title}</h3><p>Attempts {state.attempts.length}/{state.assessment.maxAttempts}; pass threshold {state.assessment.passPercent}%</p>{state.assessment.questions.map((q,i)=><fieldset key={i} className="rounded border p-3"><legend>{q.prompt}</legend>{q.options.map((option,j)=><label key={j} className="block"><input type="radio" name={'question-'+i} checked={answers[i]===j} onChange={()=>{attemptId.current=null;setAnswers(a=>({...a,[i]:j}));}} required/> {option}</label>)}</fieldset>)}<button className={button} disabled={busy||state.attempts.length>=state.assessment.maxAttempts||Object.keys(answers).length!==state.assessment.questions.length}>Submit assessment</button>{state.attempts.map(a=><p key={a.id}>{a.score}% · {a.passed?'Passed':'Not passed'}</p>)}</form>}
   <h3 className="font-semibold">Certificate</h3>{state.certificate?<div><p>Certificate ID: {state.certificate.id}</p><p>Issued: {new Date(state.certificate.issuedAt).toLocaleDateString()} · expires: {new Date(state.certificate.expiresAt).toLocaleDateString()}</p><button className={button} onClick={()=>{const blob=new Blob([JSON.stringify(state.certificate,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='certificate-'+state.certificate.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}}>Download certificate record</button></div>:<button className={button} disabled={busy||!state.eligible} onClick={()=>void act(async()=>setState(await LearningApi.certificate(id)))}>Issue completion certificate</button>}
  </>}
 </section>;
}
