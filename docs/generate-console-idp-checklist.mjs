// Generated HTML projection of the canonical Markdown tracker; no dependencies.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

function renderTracker(source){
  const rows=[],sections=[],history=[];let current=null,inHistory=false;
  for(const line of source.split("\n")){
    const sec=line.match(/^## IDP-(\d{2}) — (.+)$/);
    if(sec){current={id:sec[1],title:sec[2],meta:""};sections.push(current);inHistory=false;continue;}
    if(line.startsWith("## Status history")){inHistory=true;current=null;continue;}
    if(current&&line.startsWith("**Ownership:**"))current.meta=line.replace(/\*\*/g,"");
    const cells=line.startsWith("|")?line.split("|").slice(1,-1).map(v=>v.trim()):[];
    if(cells.length===8&&/^IDP-\d{2}-\d{3}$/.test(cells[0])){
      const [id,check,priority,effort,status,title,done,evidence]=cells;rows.push({id,group:id.slice(4,6),check,priority,effort:Number(effort),status,title,done,evidence});
    }else if(inHistory&&cells.length===6&&/^\d{4}-\d{2}-\d{2}$/.test(cells[0]))history.push(cells);
  }
  const valid=["Closed","Verification pending","Partial","Needs enhancement","Open","External blocked"];
  if(rows.length<500||new Set(rows.map(t=>t.id)).size!==rows.length||sections.length!==12||rows.some(t=>!valid.includes(t.status)||!["P0","P1","P2"].includes(t.priority)||!Number.isFinite(t.effort)||t.effort<=0||t.check!==(t.status==="Closed"?"[x]":"[ ]")||!t.title||!t.done||!sections.some(g=>g.id===t.group)))throw Error("Invalid checklist rows");
  const json=JSON.stringify({rows,sections,history}).replace(/</g,"\\u003c").replace(/\u2028/g,"\\u2028").replace(/\u2029/g,"\\u2029");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>Saplings IDP engineering tracker</title>
<style>
:root{color-scheme:light dark;--bg:#f5f7fa;--panel:#fff;--ink:#172033;--muted:#526174;--line:#dbe2ea;--accent:#155e75;--closed:#147d55;--verify:#2769b6;--partial:#a36500;--enhance:#7253b2;--open:#64748b;--blocked:#b42318}*{box-sizing:border-box}body{margin:0;font:14px/1.5 system-ui,sans-serif;background:var(--bg);color:var(--ink)}@media(prefers-color-scheme:dark){:root{--bg:#111827;--panel:#1b2636;--ink:#e5edf7;--muted:#a8b6c8;--line:#39475a;--accent:#8ad5e7;--closed:#5bd39a;--verify:#80b9ff;--partial:#f4c36a;--enhance:#c7a6ff;--open:#b0bfd2;--blocked:#ff9c96}}main{max-width:1500px;margin:auto;padding:28px 22px 60px}h1{font-size:clamp(24px,4vw,38px);margin:0 0 8px;letter-spacing:-.03em}h2{font-size:20px;margin:0 0 12px}p{margin:6px 0 14px}.muted{color:var(--muted)}a{color:var(--accent)}.eyebrow{text-transform:uppercase;letter-spacing:.12em;font-size:11px;font-weight:700;color:var(--accent)}.panel{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:16px;margin:18px 0}.metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}.metric{border:1px solid var(--line);padding:12px;border-radius:8px;background:var(--panel)}.metric b{display:block;font-size:24px;font-variant-numeric:tabular-nums}.bar{height:12px;background:var(--line);border-radius:8px;overflow:hidden;display:flex;margin:10px 0}.bar span{height:100%;background:var(--status)}.filters{display:grid;grid-template-columns:2fr repeat(4,minmax(125px,1fr));gap:10px}label{display:flex;flex-direction:column;gap:4px;font-weight:600;font-size:12px}input,select,button{font:inherit;color:var(--ink);background:var(--panel);border:1px solid var(--line);border-radius:6px;padding:8px}button{cursor:pointer;font-weight:600}button:hover{border-color:var(--accent)}button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid var(--accent);outline-offset:2px}button:disabled{opacity:.45;cursor:default}.actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:12px}.scroll{overflow:auto;max-width:100%}table{border-collapse:collapse;width:100%;text-align:left}th,td{padding:9px 10px;border-bottom:1px solid var(--line);vertical-align:top}th{font-size:12px;color:var(--muted);background:var(--panel);position:sticky;top:0}td:first-child{white-space:nowrap;font-variant-numeric:tabular-nums}.tasks{min-width:1020px}.tasks td:nth-child(5){min-width:260px}.tasks td:nth-child(6){min-width:260px}.status{font-weight:600;color:var(--status)}.s0{--status:var(--closed)}.s1{--status:var(--verify)}.s2{--status:var(--partial)}.s3{--status:var(--enhance)}.s4{--status:var(--open)}.s5{--status:var(--blocked)}.group-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:10px}.group{border:1px solid var(--line);border-radius:8px;padding:12px;cursor:pointer;text-align:left}.group strong{display:block}.group .bar{height:7px}.group small{color:var(--muted)}.pagination{display:flex;gap:8px;align-items:center;justify-content:flex-end;flex-wrap:wrap;margin-top:12px}.notice{border-left:3px solid var(--accent);padding-left:12px}.nowrap{white-space:nowrap}.empty{text-align:center;padding:24px}.skip{position:absolute;left:-999px}.skip:focus{position:static}.footer{font-size:12px;color:var(--muted)}@media(max-width:780px){main{padding:18px 12px}.filters{grid-template-columns:1fr 1fr}.filters label:first-child{grid-column:1/-1}}@media print{body{background:white;color:black}.filters,.actions,.pagination,.skip{display:none}main{max-width:none;padding:0}.panel{break-inside:avoid}.scroll{overflow:visible}.tasks{min-width:0}th,td{font-size:9px;padding:4px}}
</style></head><body><a class="skip" href="#task-list">Skip to tasks</a><main>
<div class="eyebrow">Saplings · developer platform · canonical tracker</div><h1>Engineering execution tracker</h1><p class="muted">12 IDP workstreams · 25 original milestones · 40 original workstreams · historical baseline 5 December 2026 · current reconciliation in Markdown</p>
<p class="notice">Historical closure is not current-head release certification. Mock acceptance validates engineering, not live providers. Verification pending is merged implementation evidence awaiting acceptance. Open rows may be assessment rather than missing code. The 95% / 100% targets require separate capability and production acceptance.</p>
<p><a href="CONSOLE_IDP_ENGINEERING_CHECKLIST.md">Canonical Markdown</a> · <a href="CONSOLE_IDP_ROADMAP.md">IDP roadmap</a> · <a href="CONSOLE_CONTROL_PLANE.md">Original acceptance tracker</a> · <a href="CONSOLE_IDP_BATCH_PENDING_BACKLOG.md">Current batch reconciliation</a></p>
<section class="panel" aria-labelledby="summary-title"><h2 id="summary-title">Execution summary</h2><div id="metrics" class="metrics"></div><div id="overall-bar" class="bar" aria-label="Task status distribution"></div><p id="effort-summary" class="muted"></p></section>
<section class="panel"><h2>Workstream overview</h2><p class="muted">Select a workstream to filter the checklist. Closed counts reflect historical task-level evidence, not production readiness.</p><div id="groups" class="group-grid"></div></section>
<section class="panel" id="task-list"><h2>Task checklist</h2><div class="filters"><label>Search tasks<input id="search" type="search" placeholder="ID, task, acceptance, evidence"></label><label>Workstream<select id="group"><option value="">All workstreams</option></select></label><label>Priority<select id="priority"><option value="">All priorities</option><option>P0</option><option>P1</option><option>P2</option></select></label><label>Status<select id="status"><option value="">All statuses</option></select></label><label>Sort<select id="sort"><option value="id">Stable ID</option><option value="priority">Priority</option><option value="effort">Effort descending</option><option value="status">Status</option></select></label></div>
<div class="actions"><button id="reset" type="button">Reset filters</button><button id="csv" type="button">Export filtered CSV</button><span id="matches" role="status" class="muted"></span></div><div class="scroll"><table class="tasks"><thead><tr><th>Task ID</th><th>Priority</th><th>Hours</th><th>Status</th><th>Engineering task</th><th>Definition of done</th><th>Evidence</th></tr></thead><tbody id="rows"></tbody></table></div><div class="pagination"><label>Rows per page<select id="size"><option>25</option><option selected>50</option><option>100</option></select></label><button id="prev" type="button">Previous</button><span id="page"></span><button id="next" type="button">Next</button></div></section>
<section class="panel"><h2>Status history</h2><p class="muted">Append transitions to canonical Markdown and regenerate this page. Git history is the authoritative revision history.</p><div class="scroll"><table><thead><tr><th>Date</th><th>Task ID</th><th>Previous</th><th>New</th><th>Actor / change</th><th>Evidence</th></tr></thead><tbody id="history"></tbody></table></div></section>
<p class="footer">Estimates are planning person-hours, not delivery commitments. External wait is excluded. This HTML contains no network requests, account data or browser storage. Use the Markdown checklist to update status.</p></main>
<script type="application/json" id="data">${json}</script>
<script>
'use strict';
const data=JSON.parse(document.getElementById('data').textContent);
const statuses=['Closed','Verification pending','Partial','Needs enhancement','Open','External blocked'];
const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x;};
const count=(rows,s)=>rows.filter(r=>r.status===s).length;
const sum=rows=>rows.reduce((n,r)=>n+r.effort,0);
function bar(rows){const b=el('div',undefined,'bar');b.setAttribute('aria-label',statuses.map(s=>s+': '+count(rows,s)).join(', '));statuses.forEach((s,i)=>{const n=count(rows,s);if(n){const x=el('span',undefined,'s'+i);x.style.width=(100*n/rows.length)+'%';x.title=s+': '+n;b.append(x);}});return b;}
function metric(label,value,cls){const x=el('div',undefined,'metric');x.append(el('span',label,'muted'),el('b',String(value),cls));$('metrics').append(x);}
metric('Total tasks',data.rows.length);
statuses.forEach((s,i)=>metric(s,count(data.rows,s),'status s'+i));
const isAssessment=r=>r.status==='Open'&&r.evidence.includes('Assessment pending:');
metric('Assessment (subset of Open)',data.rows.filter(isAssessment).length);
metric('Documented dev (Open/Partial/Enhancement less assessment)',data.rows.filter(r=>['Open','Partial','Needs enhancement'].includes(r.status)&&!isAssessment(r)).length);
const closed=data.rows.filter(r=>r.status==='Closed'),remaining=data.rows.filter(r=>r.status!=='Closed'),blocked=data.rows.filter(r=>r.status==='External blocked');
$('overall-bar').replaceWith(bar(data.rows));
$('effort-summary').textContent='Task closure: '+(100*closed.length/data.rows.length).toFixed(1)+'% · Reference effort-weighted closure: '+(100*sum(closed)/sum(data.rows)).toFixed(1)+'% · Outstanding original reference effort: '+sum(remaining).toLocaleString()+' person-hours, including '+sum(blocked)+' live-validation hours. Not an IDP readiness score.';
for(const g of data.sections){const opt=el('option','IDP-'+g.id+' · '+g.title);opt.value=g.id;$('group').append(opt);const rows=data.rows.filter(r=>r.group===g.id),b=el('button',undefined,'group');b.type='button';b.append(el('strong','IDP-'+g.id+' · '+g.title),bar(rows),el('small',count(rows,'Closed')+'/'+rows.length+' closed · '+sum(rows.filter(r=>r.status!=='Closed'))+'h original outstanding'));b.title=g.meta;b.addEventListener('click',()=>{$('group').value=g.id;current=0;render();$('task-list').scrollIntoView({block:'start'});});$('groups').append(b);}
for(const s of statuses){const o=el('option',s);o.value=s;$('status').append(o);}
for(const h of data.history){const tr=el('tr');h.forEach(v=>tr.append(el('td',v)));$('history').append(tr);}
let current=0;
function filtered(){const query=$('search').value.trim().toLowerCase();const rows=data.rows.filter(r=>(!$('group').value||r.group===$('group').value)&&(!$('priority').value||r.priority===$('priority').value)&&(!$('status').value||r.status===$('status').value)&&(!query||Object.values(r).join(' ').toLowerCase().includes(query)));const by=$('sort').value;return rows.sort((a,b)=>{let v=by==='priority'?a.priority.localeCompare(b.priority):by==='effort'?b.effort-a.effort:by==='status'?statuses.indexOf(a.status)-statuses.indexOf(b.status):0;return v||a.id.localeCompare(b.id);});}
function render(){const rows=filtered(),size=Number($('size').value),pages=Math.max(1,Math.ceil(rows.length/size));current=Math.min(current,pages-1);$('rows').replaceChildren();for(const r of rows.slice(current*size,(current+1)*size)){const tr=el('tr');tr.append(el('td',r.id),el('td',r.priority),el('td',String(r.effort)),el('td',(r.status==='Closed'?'✓ ':'')+r.status,'status s'+statuses.indexOf(r.status)),el('td',r.title),el('td',r.done),el('td',r.evidence));$('rows').append(tr);}if(!rows.length){const tr=el('tr'),td=el('td','No matching tasks.','empty');td.colSpan=7;tr.append(td);$('rows').append(tr);}$('matches').textContent=rows.length+' matching tasks · '+sum(rows.filter(r=>r.status!=='Closed'))+'h original outstanding';$('page').textContent='Page '+(current+1)+' of '+pages;$('prev').disabled=current===0;$('next').disabled=current>=pages-1;}
for(const id of ['search','group','priority','status','sort','size'])$(id).addEventListener(id==='search'?'input':'change',()=>{current=0;render();});
$('prev').addEventListener('click',()=>{current--;render();});$('next').addEventListener('click',()=>{current++;render();});
$('reset').addEventListener('click',()=>{for(const id of ['search','group','priority','status'])$(id).value='';$('sort').value='id';current=0;render();});
$('csv').addEventListener('click',()=>{const quote=v=>'"'+String(v).replace(/"/g,'""')+'"';const lines=[['ID','Priority','Effort hours','Status','Task','Acceptance','Evidence'],...filtered().map(r=>[r.id,r.priority,r.effort,r.status,r.title,r.done,r.evidence])];const csv=lines.map(row=>row.map(quote).join(',')).join('\\r\\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=el('a');a.href=url;a.download='saplings-idp-filtered.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
render();
</script></body></html>
`;
}

const markdown = fileURLToPath(new URL('./CONSOLE_IDP_ENGINEERING_CHECKLIST.md', import.meta.url));
const output = fileURLToPath(new URL('./CONSOLE_IDP_ENGINEERING_CHECKLIST.html', import.meta.url));
const html = renderTracker(readFileSync(markdown, 'utf8'));
if (process.argv.includes('--check')) {
  if (readFileSync(output, 'utf8') !== html) throw Error('Checklist HTML is stale; regenerate it');
  console.log('Checklist HTML matches canonical Markdown');
} else {
  writeFileSync(output, html);
  console.log('Generated checklist HTML');
}
