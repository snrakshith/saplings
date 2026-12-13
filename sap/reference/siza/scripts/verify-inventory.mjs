import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
const baseline='4e069e3235ab2b99026dd39a450c1236437ac06c';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:16*1024*1024});
const old=git('ls-tree','-r','--name-only',baseline,'platforms/loki').trim().split('\n');
const current=new Set(git('ls-tree','-r','--name-only','HEAD','apps/siza').trim().split('\n'));
const {moves,retired}=JSON.parse(readFileSync(new URL('../docs/ui-source-moves.json',import.meta.url),'utf8'));
const destinations=new Map(moves.map(({from,to})=>['apps/siza/'+from,'apps/siza/'+to]));
const retirements=new Set(retired.map(({from})=>'apps/siza/'+from));
const intentionallyRetired=[],missing=[];
for(const p of old){
 const renamed=p.replace('platforms/loki/','apps/siza/').replace('/src/loki.mjs','/src/siza.mjs').replace('/LokiModule.','/SizaModule.');
 if(current.has(destinations.get(renamed)??renamed))continue;
 if(retirements.has(renamed))intentionallyRetired.push(renamed);else missing.push(p);
}
console.log(JSON.stringify({baseline,originalFiles:old.length,retained:old.length-intentionallyRetired.length-missing.length,intentionallyRetired,missing},null,2));
if(!old.length||old.length!==519||missing.length)process.exitCode=1;
