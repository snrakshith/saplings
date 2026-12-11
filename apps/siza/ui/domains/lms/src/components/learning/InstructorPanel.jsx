import {useEffect,useState} from 'react';
import {CourseApi,LearningApi} from '../../lib/api.js';
import {useAuth} from '../../context/AuthContext.jsx';
export default function InstructorPanel({course,refresh}){
 const {user}=useAuth();
 const [requests,setRequests]=useState([]),[report,setReport]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [quiz,setQuiz]=useState(()=>course.assessment??{title:'Course assessment',maxAttempts:3,passPercent:70,questions:[{prompt:'',options:['',''],correct:0}]});
 const id=course._id;
 async function load(){const [a,b]=await Promise.all([LearningApi.requests(id),LearningApi.report(id)]);setRequests(a);setReport(b);}
 useEffect(()=>{load().catch(e=>setError(e.message));},[id,course.contentRevision]);
 async function act(fn){setBusy(true);setError('');try{await fn();await load();refresh();}catch(e){setError(e.message);}finally{setBusy(false);}}
 function updateQuestion(i,change){setQuiz(q=>({...q,questions:q.questions.map((old,n)=>n===i?{...old,...change}:old)}));}
 return <section className="space-y-4 rounded-xl border bg-white p-5"><h2 className="text-xl font-semibold">Publication and learning operations</h2><p>Review: {course.reviewStatus??'draft'} · revision {course.contentRevision??1}</p>
 {error&&<p role="alert" className="text-rose-700">{error}</p>}
 <button disabled={busy||course.reviewStatus==='pending'||course.status==='published'} onClick={()=>void act(()=>CourseApi.updateStatus(id,{status:'published'}))}>Submit for publication approval</button>
 {user?.workspaceRole==='admin'&&<button disabled={busy||course.reviewStatus!=='pending'} onClick={()=>void act(()=>LearningApi.approve(id))}>Approve and publish</button>}
 <h3 className="font-semibold">Enrollment requests</h3>{requests.length===0?<p>No pending requests</p>:requests.map(learner=><div key={learner}>{learner} <button disabled={busy||course.status!=='published'} onClick={()=>void act(()=>LearningApi.approveEnrollment(id,learner))}>Approve enrollment</button></div>)}
 <h3 className="font-semibold">Learning report</h3>{report&&<dl className="grid grid-cols-2 gap-2">{Object.entries(report).filter(([k])=>k!=='limited').map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}{report?.limited&&<p>Report limited to 1000 learner records.</p>}
 <form className="space-y-3" onSubmit={e=>{e.preventDefault();void act(()=>LearningApi.assessment(id,quiz));}}><h3 className="font-semibold">Assessment authoring</h3><label className="block">Title <input required value={quiz.title} onChange={e=>setQuiz(q=>({...q,title:e.target.value}))}/></label><label className="block">Pass percentage <input type="number" min="1" max="100" value={quiz.passPercent} onChange={e=>setQuiz(q=>({...q,passPercent:Number(e.target.value)}))}/></label><label className="block">Maximum attempts <input type="number" min="1" max="20" value={quiz.maxAttempts} onChange={e=>setQuiz(q=>({...q,maxAttempts:Number(e.target.value)}))}/></label>
 {quiz.questions.map((question,i)=><fieldset key={i} className="space-y-2 rounded border p-3"><legend>Question {i+1}</legend><input required aria-label="Question prompt" value={question.prompt} onChange={e=>updateQuestion(i,{prompt:e.target.value})}/>{question.options.map((option,j)=><label className="block" key={j}><input type="radio" name={'correct-'+i} checked={question.correct===j} onChange={()=>updateQuestion(i,{correct:j})}/> Correct <input required aria-label={'Option '+(j+1)} value={option} onChange={e=>updateQuestion(i,{options:question.options.map((o,n)=>n===j?e.target.value:o)})}/></label>)}<button type="button" disabled={question.options.length>=8} onClick={()=>updateQuestion(i,{options:[...question.options,'']})}>Add option</button> <button type="button" disabled={quiz.questions.length===1} onClick={()=>setQuiz(q=>({...q,questions:q.questions.filter((_,n)=>n!==i)}))}>Remove question</button></fieldset>)}
 <button type="button" disabled={quiz.questions.length>=100} onClick={()=>setQuiz(q=>({...q,questions:[...q.questions,{prompt:'',options:['',''],correct:0}]}))}>Add question</button> <button disabled={busy}>Save assessment as draft</button></form></section>;
}
