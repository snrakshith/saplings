import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {readFileSync,lstatSync} from 'node:fs';
import {resolve} from 'node:path';
const retired=['martin/flow','platforms/altair'];
const current=['platforms/podium/runtime/flow','platforms/podium/runtime/altair'];
const historical=/^(?:platforms\/podium\/docs\/FLOW-ALTAIR-[^/]+\.md|scripts\/podium-delivery-audit\.mjs|tests\/podium-delivery-audit\.test\.mjs)$/;
const isText=/\.(?:[cm]?[jt]sx?|json|ya?ml|toml|md|mdx|sh|bash|txt|xml|html|css|scss|tf|hcl|lock|properties|ini|conf|dockerfile)$/i;
export function auditDeliveryPaths(files,read){
 const oldPaths=[],references=[],unreadable=[],counts=Object.fromEntries(current.map(p=>[p,0]));
 for(const file of files){
  if(retired.some(p=>file===p||file.startsWith(p+'/')))oldPaths.push(file);
  for(const root of current)if(file.startsWith(root+'/'))counts[root]++;
  if(historical.test(file)||(!isText.test(file)&&!/(?:^|\/)(?:Dockerfile|Makefile|\.gitignore|\.dockerignore|\.npmrc)$/.test(file)))continue;
  let content;
  try{content=read(file);}catch{unreadable.push(file);continue;}
  if(content===null){unreadable.push(file);continue;}
  const lines=content.split('\n');
  for(let i=0;i<lines.length;i++)for(const old of retired){
   const escaped=old.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
   if(new RegExp('(^|[^a-zA-Z0-9_-])'+escaped+'(?=$|[^a-zA-Z0-9_-])').test(lines[i]))references.push({file,line:i+1,retired:old});
  }
 }
 return {trackedFiles:files.length,relocatedFiles:counts,oldPaths,references,unreadable,ok:!oldPaths.length&&!references.length&&!unreadable.length&&Object.values(counts).every(n=>n>0)};
}
/** Check root package ownership and prevent active code from reimporting standalone
 * development clients. No third-party YAML parser is needed for the root's flat
 * package glob list. A missing or changed layout fails closed. */
export function auditWorkspaceBoundary(files,read){
 const errors=[],workspace=read('pnpm-workspace.yaml'),lock=read('pnpm-lock.yaml'),root=JSON.parse(read('package.json')),podium=JSON.parse(read('platforms/podium/package.json'));
 for(const path of current){
  if(!workspace.split('\n').some(line=>line.trim()==="- '!"+path+"/**'"))errors.push('Missing explicit fixture exclusion: '+path);
  if(lock.split('\n').some(line=>line.startsWith('  '+path+'/')||line==='  '+path+':'))errors.push('Legacy fixture importer in root lock: '+path);
 }
 if(!/^  platforms\/podium:\s*$/m.test(lock))errors.push('Podium lock importer missing');
 if(!/^pnpm@10\./.test(root.packageManager??''))errors.push('Root package manager mismatch');
 for(const dep of ['@saplings/types','@saplings/sdk','@saplings/infra'])if(podium.dependencies?.[dep]!=='workspace:*')errors.push('Missing canonical workspace dependency: '+dep);
 const active=files.filter(p=>/^(?:platforms\/podium\/src\/|packages\/(?:sdk|types)\/src\/)/.test(p)&&/\.[cm]?[jt]sx?$/.test(p));
 for(const file of active){
  let content;try{content=read(file);}catch{errors.push('Unreadable active source: '+file);continue;}
  if(typeof content!=='string'){errors.push('Unreadable active source: '+file);continue;}
  if(/['"]@(?:mobile|dbaas)\//.test(content)||/['"][^'"]*runtime\/(?:flow|altair)\//.test(content))errors.push('Legacy fixture import: '+file);
 }
 return {activeSources:active.length,errors,ok:errors.length===0};
}
export function runDeliveryAudit(){
 const cwd=execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trim();
 const files=execFileSync('git',['ls-files','-z'],{cwd,encoding:'utf8',maxBuffer:16*1024*1024}).split('\0').filter(Boolean);
 const read=file=>{
  const path=resolve(cwd,file),st=lstatSync(path);
  if(!st.isFile()||st.size>8*1024*1024)return null;
  const bytes=readFileSync(path);
  return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
 };
 const paths=auditDeliveryPaths(files,read),workspace=auditWorkspaceBoundary(files,read);
 return {...paths,workspace,ok:paths.ok&&workspace.ok};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const result=runDeliveryAudit();console.log(JSON.stringify(result,null,2));if(!result.ok)process.exitCode=1;
}
