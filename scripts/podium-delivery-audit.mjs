import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {readFileSync,lstatSync} from 'node:fs';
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
export function runDeliveryAudit(){
 const files=execFileSync('git',['ls-files','-z'],{encoding:'utf8',maxBuffer:16*1024*1024}).split('\0').filter(Boolean);
 return auditDeliveryPaths(files,file=>{
  const st=lstatSync(file);
  if(!st.isFile()||st.size>8*1024*1024)return null;
  const bytes=readFileSync(file);
  return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const result=runDeliveryAudit();console.log(JSON.stringify(result,null,2));if(!result.ok)process.exitCode=1;
}
