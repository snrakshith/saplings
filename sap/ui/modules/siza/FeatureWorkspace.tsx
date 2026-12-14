import {TypedContentEditor} from './TypedContentEditor.tsx';
import {EditorialOrganization} from './EditorialOrganization.tsx';
import {EditorialTemplates} from './EditorialTemplates.tsx';
import {FormResponder} from './FormResponder.tsx';
import {SizaRecordWorkspaces} from './SizaRecordWorkspaces.tsx';
import {originalFormaDraft} from '../../../shared/forma-import.ts';
import {CurriculumEditor} from './CurriculumEditor.tsx';
import {OperationsWorkspace} from './OperationsWorkspace.tsx';
import { downloadText } from '../../app/download.ts';
import { originalDcsDraft } from '../../../shared/dcs-import.ts';
import { normalizeQuestions } from '../../../shared/content.ts';
import { BlockEditor, QuestionEditor } from './ContentEditor.tsx';
import { BusinessWorkspace } from './BusinessWorkspace.tsx';
import { VaultaWorkspace } from './VaultaWorkspace.tsx';
import { useState } from 'react';
import { useSession } from '../../app/session.tsx';
import { useApi } from '../../app/api.ts';
import { Button, Field, Notice, Panel, Result } from '../../components/primitives.tsx';
import { features, featureInput, transitionAllowed } from '../../../shared/siza.ts';
import type { FeatureId, SizaRecord } from '../../../shared/siza.ts';
import { permits } from '../../../shared/identity.ts';

export function FeatureWorkspace() {
  const [selected, setSelected] = useState<FeatureId>('flags');
  return <section><h2>Siza applications</h2><div className="actions" aria-label="Siza applications">{features.map((f) =>
    <Button key={f.id} aria-pressed={selected === f.id} onClick={() => setSelected(f.id)}>{f.name}</Button>)}</div>
    {selected === 'vaulta' ? <VaultaWorkspace /> : selected === 'business-suite' ? <BusinessWorkspace /> : <Feature key={selected} feature={selected} />}</section>;
}
function Feature({ feature }: { feature: FeatureId }) {
  const definition = features.find((f) => f.id === feature)!;
  const { principal, token } = useSession();
  const { run, busy, error } = useApi();
  const [name, setName] = useState('');
  const [data, setData] = useState(JSON.stringify(definition.example, null, 2));
  const [items, setItems] = useState<SizaRecord[]>([]);
  const [editing, setEditing] = useState<SizaRecord | null>(null);
  const [comment, setComment] = useState('');
  const [modelSpec,setModelSpec]=useState('{"slug":"articles","name":"Articles","kind":"collection","fields":{"title":{"type":"text","required":true}},"expectedRevision":0}');
  const [taskSearch,setTaskSearch]=useState(''),[taskStatus,setTaskStatus]=useState(''),[taskFavorite,setTaskFavorite]=useState(false),[taskAfter,setTaskAfter]=useState('');
  const [account, setAccount] = useState('');
  const [lookupName,setLookupName]=useState(''),[lookupProject,setLookupProject]=useState('default'),[lookupEnvironment,setLookupEnvironment]=useState('development');
  const [attributes,setAttributes]=useState('{}');
  const [message, setMessage] = useState('');
  const [result, setResult] = useState<unknown>(null);
  const [exportCursor,setExportCursor]=useState('');
  const [exportForm,setExportForm]=useState('');
  const [originalDraft,setOriginalDraft]=useState('');
  const [answers, setAnswers] = useState('[]');
  const [responding,setResponding]=useState('');
  const [restoreRevision,setRestoreRevision]=useState('');
  const [assessment, setAssessment] = useState('{"questions":[{"prompt":"What did you learn?","choices":["A","B"],"correct":0}],"passPercent":100}');
  const [quizAnswers, setQuizAnswers] = useState('[0]');
  const [learner, setLearner] = useState('');
  const [lesson, setLesson] = useState(0);
  const base = '/siza/features/' + feature;
  let draft: Record<string, unknown> = {}; try { const parsed=JSON.parse(data); if(parsed && typeof parsed==='object' && !Array.isArray(parsed)) draft=parsed; } catch { /* preserve invalid JSON for correction */ }
  const changeDraft=(patch:Record<string,unknown>)=>setData(JSON.stringify({...draft,...patch},null,2));
  const blockFeature=['cms','content-studio','web-builder'].includes(feature);
  const writable = principal && permits(principal.role, 'write');
  async function refresh() { const value = await run<{ items: SizaRecord[] }>(base); if (value) setItems(value.items); }
  return <><Panel title={definition.name}>
    <p>Native workflow · {definition.label}</p>{['forma', 'cms', 'content-studio', 'web-builder'].includes(feature) && <p>Set public to true in record data before publishing to enable a public link. Published content uses escaped structured blocks.</p>}
    {['cms','content-studio'].includes(feature)&&writable&&<><Field label="Content model definition"><textarea value={modelSpec} onChange={e=>setModelSpec(e.target.value)}/></Field><Button disabled={busy} onClick={async()=>setResult(await run('/siza/features/cms/models'))}>List content models</Button><Button disabled={busy||!principal||!permits(principal.role,'members')} onClick={async()=>{try{setResult(await run('/siza/features/cms/models',JSON.parse(modelSpec)));}catch{setMessage('Invalid model JSON.');}}}>Register model revision</Button><p>Bind a record using model, modelRevision, fields and values in its data.</p></>}
    <form onSubmit={async (e) => {
      e.preventDefault(); setMessage('');
      let input; try { input = featureInput(feature, { name, data: JSON.parse(data) }); } catch { input = null; }
      if (!input) { setMessage('Invalid name or feature data. Use the example format.'); return; }
      if (await run(editing ? base + '/' + editing.id + '/update' : base, editing ? { ...input, revision: editing.revision } : input)) { setEditing(null); setName(''); setData(JSON.stringify(definition.example, null, 2)); await refresh(); }
    }}>
      <Field label={definition.label + ' name'}><input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label={definition.label + ' data'}><textarea value={data} onChange={(e) => setData(e.target.value)} /></Field>
      {blockFeature && <BlockEditor value={draft.blocks ?? (typeof draft.body==='string'?[draft.body]:undefined)} onChange={blocks=>changeDraft({blocks})} />}
      {['cms','content-studio'].includes(feature)&&<><Field label="Content locale"><input value={typeof draft.locale==='string'?draft.locale:''} placeholder="en-US" onChange={e=>{const next={...draft};if(e.target.value)next.locale=e.target.value;else delete next.locale;setData(JSON.stringify(next,null,2));}}/></Field><Field label="SEO title"><input maxLength={70} value={typeof (draft.seo as {title?:unknown}|undefined)?.title==='string'?(draft.seo as {title:string}).title:''} onChange={e=>changeDraft({seo:{...(typeof draft.seo==='object'&&draft.seo?draft.seo:{}),title:e.target.value}})}/></Field><TypedContentEditor draft={draft} change={changeDraft}/><p>Typed relation fields may target same-tenant model records; media fields use registered asset IDs.</p></>}
      {feature==='forma'&&<><Field label="Form description"><textarea maxLength={10000} value={String(draft.description??'')} onChange={e=>changeDraft({description:e.target.value})}/></Field><Field label="Access mode"><select value={String(draft.accessMode??(draft.public===true?'public':'private'))} onChange={e=>changeDraft({accessMode:e.target.value,public:e.target.value!=='private',...(e.target.value!=='private'?{singleResponse:false}:{})})}>{['private','public','embed'].map(x=><option key={x}>{x}</option>)}</select></Field>{(['opensAt','closesAt'] as const).map(k=><Field key={k} label={k==='opensAt'?'Opens at (UTC)':'Closes at (UTC)'}><input type="datetime-local" value={typeof draft[k]==='string'&&Number.isFinite(Date.parse(String(draft[k])))?new Date(String(draft[k])).toISOString().slice(0,16):''} onChange={e=>{const next={...draft};if(e.target.value)next[k]=new Date(e.target.value+'Z').toISOString();else delete next[k];setData(JSON.stringify(next,null,2));}}/></Field>)}
      <Field label="Require authenticated single response"><input type="checkbox" checked={draft.singleResponse===true} onChange={e=>changeDraft(e.target.checked?{singleResponse:true,public:false,accessMode:'private'}:{singleResponse:false})}/></Field><Field label="Require email question"><input type="checkbox" checked={draft.collectEmail===true} onChange={e=>changeDraft({collectEmail:e.target.checked})}/></Field><p>Optional consentQuestion uses a zero-based required yes/no question index in the record JSON.</p></>}
      {feature==='forma'&&<><Field label="Original Forma draft JSON"><textarea value={originalDraft} onChange={e=>setOriginalDraft(e.target.value)}/></Field><Button type="button" disabled={!originalDraft} onClick={()=>{try{const converted=originalFormaDraft(JSON.parse(originalDraft));if(!converted)throw Error();setName(converted.name);setData(JSON.stringify(converted.data,null,2));setMessage('Original draft imported into the editor. Review and save.');}catch{setMessage('Invalid original Forma draft.');}}}>Import original Forma draft</Button><Field label="Show response progress"><input type="checkbox" checked={draft.showProgressBar===true} onChange={e=>changeDraft({showProgressBar:e.target.checked})}/></Field></>}
      {feature==='flags'&&<><FlagLifecycleEditor draft={draft} change={changeDraft}/><Field label="Original DCS document JSON"><textarea value={originalDraft} onChange={e=>setOriginalDraft(e.target.value)}/></Field><Button type="button" disabled={!originalDraft} onClick={()=>{try{const converted=originalDcsDraft(JSON.parse(originalDraft));if(!converted)throw Error();setName(converted.name);setData(JSON.stringify(converted.data,null,2));setMessage('Original DCS document imported. Review account associations and expiry; source status was '+(converted.enabled?'enabled':'disabled')+'. Save then set the flag state explicitly.');}catch{setMessage('Invalid original DCS document or expiry timestamp.');}}}>Import original DCS document</Button></>}
      {feature==='lms'&&<CurriculumEditor data={draft} onChange={changeDraft}/>}
      {feature==='forma' && <><QuestionEditor value={draft.questions} onChange={questions=>{
        const prior=normalizeQuestions(draft.questions)??[];const old=prior[Number(draft.consentQuestion)];const next=old?.id?questions.findIndex(q=>q.id===old.id):-1;
        const update:Record<string,unknown>={...draft,questions};delete update.consentQuestion;if(next>=0)update.consentQuestion=next;setData(JSON.stringify(update,null,2));
      }} /><Field label="Explicit consent question"><select value={typeof draft.consentQuestion==='number'?String(draft.consentQuestion):''} onChange={e=>{const update={...draft};delete update.consentQuestion;if(e.target.value!=='')update.consentQuestion=Number(e.target.value);setData(JSON.stringify(update,null,2));}}><option value="">None</option>{(normalizeQuestions(draft.questions)??[]).map((q,index)=>q.required&&!q.showWhen&&['radio','select'].includes(q.kind)&&q.options?.length===2&&q.options.some(v=>v.toLowerCase()==='yes')&&q.options.some(v=>v.toLowerCase()==='no')?<option key={index} value={index}>{q.label}</option>:null)}</select></Field></>}
      {(blockFeature || feature==='forma') && <Field label="Enable public publication"><input type="checkbox" checked={draft.public===true} onChange={e=>changeDraft(feature==='forma'?{public:e.target.checked,accessMode:e.target.checked?'public':'private',...(e.target.checked?{singleResponse:false}:{})}:{public:e.target.checked})}/></Field>}
      <div className="actions"><Button disabled={!writable || busy}>{editing ? 'Save changes' : 'Create ' + definition.label.toLowerCase()}</Button>
      {editing && <Button type="button" onClick={() => { setEditing(null); setName(''); setData(JSON.stringify(definition.example, null, 2)); }}>Cancel edit</Button>}
      <Button type="button" disabled={!token || busy} onClick={refresh}>Refresh records</Button></div>
    </form>
    {feature==='task-master'&&<><Field label="Search tasks"><input value={taskSearch} onChange={e=>{setTaskSearch(e.target.value);setTaskAfter('');}}/></Field><Field label="Task status"><select value={taskStatus} onChange={e=>{setTaskStatus(e.target.value);setTaskAfter('');}}><option value="">All</option>{['todo','doing','done'].map(x=><option key={x}>{x}</option>)}</select></Field><Field label="Favorites only"><input type="checkbox" checked={taskFavorite} onChange={e=>{setTaskFavorite(e.target.checked);setTaskAfter('');}}/></Field><Button disabled={!token||busy} onClick={async()=>{const q=new URLSearchParams({search:taskSearch,...(taskStatus?{status:taskStatus}:{}),...(taskFavorite?{favorite:'true'}:{}),...(taskAfter?{after:taskAfter}:{})});const page=await run<{items:SizaRecord[];nextCursor:string|null}>(base+'/search?'+q);if(page){setItems(page.items);setTaskAfter(page.nextCursor??'');}}}>{taskAfter?'Next task page':'Search tasks'}</Button></>}
    {feature === 'task-master' && <Button disabled={!token || busy} onClick={async () => setResult(await run(base + '/board'))}>Task board and overdue summary</Button>}
    {feature === 'task-master' && <Field label="Task comment"><textarea maxLength={4000} value={comment} onChange={e => setComment(e.target.value)} /></Field>}
    {feature === 'flags' && <><Field label="Account to evaluate"><input value={account} onChange={(e) => setAccount(e.target.value)} /></Field><Field label="Target attributes (JSON)"><textarea value={attributes} onChange={e=>setAttributes(e.target.value)}/></Field></>}
    {feature === 'forma' && <Field label="Answers (JSON array)"><textarea value={answers} onChange={(e) => setAnswers(e.target.value)} /></Field>}
    {feature==='flags'&&<><h3>Check flag status by name</h3><Field label="Flag name"><input value={lookupName} onChange={e=>setLookupName(e.target.value)}/></Field><Field label="Project"><input value={lookupProject} onChange={e=>setLookupProject(e.target.value)}/></Field><Field label="Environment"><select value={lookupEnvironment} onChange={e=>setLookupEnvironment(e.target.value)}>{['development','staging','production'].map(v=><option key={v}>{v}</option>)}</select></Field><Field label="Account for status check"><input value={account} onChange={e=>setAccount(e.target.value)}/></Field><Button disabled={busy||!lookupName||!lookupProject||!account} onClick={async()=>{try{setResult(await run(base+'/by-name/evaluate',{name:lookupName,projectId:lookupProject,environment:lookupEnvironment,account,attributes:JSON.parse(attributes)}));}catch{setMessage('Invalid attributes JSON.');}}}>Check flag status</Button></>}
    {feature === 'lms' && <><p>Optional chapters contain sections with stable IDs, titles and draft/published status.</p><Field label="Lesson index (starts at 0)"><input type="number" min={0} value={lesson} onChange={(e) => setLesson(Number(e.target.value))} /></Field>{writable && <><Field label="Assessment JSON"><textarea value={assessment} onChange={e => setAssessment(e.target.value)} /></Field><Field label="Learner member ID"><input value={learner} onChange={e => setLearner(e.target.value)} /></Field></>}<Field label="Quiz answer indexes (JSON)"><input value={quizAnswers} onChange={e => setQuizAnswers(e.target.value)} /></Field></>}
    {['cms','content-studio','forma'].includes(feature)&&writable&&<Field label="Historical revision to restore"><input type="number" min={1} step={1} value={restoreRevision} onChange={e=>setRestoreRevision(e.target.value)}/></Field>}
    {feature==='forma'&&items.some(x=>x.id===responding&&x.state==='published')&&<FormResponder key={responding+':'+items.find(x=>x.id===responding)?.revision} record={items.find(x=>x.id===responding)!}/>}
    {items.map((item) => <article className="module-card" key={item.id}>
      <strong>{item.name}</strong>
      {item.state === 'published' && item.data.public === true && principal && ['forma', 'cms', 'content-studio', 'web-builder'].includes(feature) && <a href={'/public/' + encodeURIComponent(principal.tenantId) + '/' + feature + '/' + item.id} target="_blank" rel="noreferrer">Open public publication</a>}<span>{item.state} · revision {item.revision} · ID {item.id}</span><Result value={item.data} />
      <div className="actions"><Button disabled={!writable || busy || ['published', 'archived', 'closed', 'trashed', 'won', 'lost'].includes(item.state)} onClick={() => { setEditing(item); setName(item.name); setData(JSON.stringify(item.data, null, 2)); }}>Edit</Button>
      {writable && <Button disabled={busy} onClick={async () => setResult(await run(base + '/' + item.id + '/history'))}>Revision history</Button>}
      {writable&&['cms','content-studio','forma'].includes(feature)&&item.state==='draft'&&<Button disabled={busy||!Number.isSafeInteger(Number(restoreRevision))||Number(restoreRevision)<1||Number(restoreRevision)>=item.revision} onClick={async()=>{const row=await run(base+'/'+item.id+'/restore',{revision:Number(restoreRevision),expectedRevision:item.revision});if(row){setResult(row);await refresh();}}}>Restore historical draft</Button>}
      {feature === 'task-master' && <><Button disabled={!token || busy} onClick={async () => setResult(await run(base + '/' + item.id + '/favorite', { favorite: true }))}>Favorite</Button><Button disabled={!token || busy} onClick={async () => setResult(await run(base + '/' + item.id + '/favorite', { favorite: false }))}>Unfavorite</Button><Button disabled={!writable || busy} onClick={async () => { if (await run(base + '/' + item.id + '/duplicate', { name: item.name.slice(0, 110) + '-copy' })) await refresh(); }}>Duplicate task</Button><Button disabled={!token || busy} onClick={async () => setResult(await run(base + '/' + item.id + '/comments'))}>View comments</Button><Button disabled={!writable || busy || !comment.trim()} onClick={async () => { const response = await run(base + '/' + item.id + '/comments', { body: comment }); if (response) { setComment(''); setResult(await run(base + '/' + item.id + '/comments')); } }}>Add comment</Button></>}
      {feature === 'forma' && writable && <><Button disabled={busy} onClick={async () => setResult(await run(base + '/' + item.id + '/stats'))}>Response analytics</Button><Button disabled={busy} onClick={async()=>{const value=await run<{csv:string;count:number;limit:number;nextCursor:string|null}>(base+'/'+item.id+'/export-keyed'+(exportForm===item.id&&exportCursor?'?after='+encodeURIComponent(exportCursor):''));if(value){downloadText(item.name+'-responses.csv',value.csv,'text/csv;charset=utf-8');setExportForm(item.id);setExportCursor(value.nextCursor??'');setMessage('Exported '+value.count+' responses. '+(value.nextCursor?'Click again for next page.':'End of export.'));}}}>{exportForm===item.id&&exportCursor?'Export next CSV page':'Export keyed responses CSV'}</Button></>}
      {feature === 'flags' && <Button disabled={!token || busy || !account} onClick={async () => {try {setMessage('');setResult(await run(base+'/'+item.id+'/evaluate',{account,attributes:JSON.parse(attributes)}));}catch{setMessage('Invalid targeting attributes JSON.');}}}>Evaluate flag</Button>}
      {definition.states.filter((state) => transitionAllowed(feature, item.state, state)).map((state) =>
        <Button key={state} disabled={!writable || busy} onClick={async () => {
          if (await run(base + '/' + item.id + '/transition', { revision: item.revision, state })) await refresh();
        }}>{state}</Button>)}
      {feature==='forma'&&item.state==='published'&&<Button disabled={!token||busy} onClick={()=>setResponding(item.id)}>Open authenticated form</Button>}
      {feature === 'forma' && item.state === 'published' && <Button disabled={!token || busy} onClick={async () => {
        try { setResult(await run(base + '/' + item.id + '/submit', { answers: JSON.parse(answers),revision:item.revision })); } catch { setMessage('Invalid answers JSON.'); }
      }}>Submit answers</Button>}
      {feature==='lms'&&item.state==='published'&&<Button disabled={busy||!token} onClick={async()=>setResult(await run('/siza/learning/'+item.id+'/curriculum'))}>View curriculum and progress</Button>}
      {feature === 'forma' && writable && <Button disabled={busy} onClick={async () => setResult(await run(base + '/' + item.id + '/submissions'))}>View responses</Button>}
      {feature === 'lms' && item.state === 'draft' && writable && <Button disabled={busy} onClick={async () => { try { setResult(await run('/siza/learning/' + item.id + '/assessment', JSON.parse(assessment))); } catch { setMessage('Invalid assessment JSON.'); } }}>Save assessment</Button>}
      {feature === 'lms' && item.state === 'published' && <><Button disabled={!token || busy} onClick={async () => setResult(await run('/siza/learning/' + item.id + '/enroll', {}))}>Enroll</Button><Button disabled={!token || busy} onClick={async () => setResult(await run(base + '/' + item.id + '/learn', { lesson }))}>Complete lesson</Button><Button disabled={!token || busy} onClick={async () => setResult(await run('/siza/learning/' + item.id + '/assessment'))}>View assessment</Button><Button disabled={!token || busy} onClick={async () => { try { setResult(await run('/siza/learning/' + item.id + '/attempt', { answers: JSON.parse(quizAnswers) })); } catch { setMessage('Invalid answer JSON.'); } }}>Submit assessment</Button><Button disabled={!token || busy} onClick={async () => setResult(await run('/siza/learning/' + item.id + '/certificate', {}))}>Issue certificate</Button>{writable && <><Button disabled={busy || !learner} onClick={async () => setResult(await run('/siza/learning/' + item.id + '/approve', { userId: learner }))}>Approve learner</Button><Button disabled={busy} onClick={async () => setResult(await run('/siza/learning/' + item.id + '/report'))}>Learning report</Button></>}</>}</div>
    </article>)}
    {(message || error) && <Notice error>{message || error}</Notice>}<Result value={result} />
  </Panel>{writable&&(feature==='cms'||feature==='content-studio')&&<><EditorialTemplates feature={feature} items={items} refresh={refresh}/><EditorialOrganization feature={feature} items={items}/></>}<SizaRecordWorkspaces feature={feature} items={items} refresh={refresh}/><OperationsWorkspace feature={feature} items={items}/></>;
}

function FlagLifecycleEditor({draft,change}:{draft:Record<string,unknown>;change:(patch:Record<string,unknown>)=>void}){
 const poc=draft.poc&&typeof draft.poc==='object'&&!Array.isArray(draft.poc)?draft.poc as Record<string,unknown>:{};
 const expiry=typeof draft.expiresAt==='number'&&Number.isFinite(draft.expiresAt)&&Math.abs(draft.expiresAt)<=8640000000000000?new Date(draft.expiresAt).toISOString().slice(0,16):'';
 return <fieldset><legend>Flag lifecycle and ownership</legend>
 <Field label="Flag project"><input value={String(draft.projectId??'default')} onChange={e=>change({projectId:e.target.value})}/></Field>
 <Field label="Flag environment"><select value={String(draft.environment??'development')} onChange={e=>change({environment:e.target.value})}>{['development','staging','production'].map(v=><option key={v}>{v}</option>)}</select></Field>
 <Field label="Expires at (UTC; blank means no expiry)"><input type="datetime-local" value={expiry} onChange={e=>change({expiresAt:e.target.value?Date.parse(e.target.value+'Z'):null})}/></Field>
 <Field label="Rollout percentage"><input type="number" min={0} max={100} value={String(draft.rolloutPercent??100)} onChange={e=>change({rolloutPercent:Number(e.target.value)})}/></Field>
 <Field label="Association-only targeting (original DCS)"><input type="checkbox" checked={draft.associationOnly===true} onChange={e=>change({associationOnly:e.target.checked})}/></Field>
 <Field label="Require registered account"><input type="checkbox" checked={draft.requireRegisteredAccount===true} onChange={e=>change({requireRegisteredAccount:e.target.checked})}/></Field>
 {(['name','escalationMail','oncallId'] as const).map(k=><Field key={k} label={k==='name'?'Point of contact':k==='escalationMail'?'Escalation email':'On-call ID'}><input type={k==='escalationMail'?'email':'text'} maxLength={200} value={String(poc[k]??'')} onChange={e=>change({poc:{...poc,[k]:e.target.value}})}/></Field>)}
 <p>Expiry disables evaluation even for explicit account overrides. Account mappings and rule precedence remain revision-fenced.</p></fieldset>;
}
