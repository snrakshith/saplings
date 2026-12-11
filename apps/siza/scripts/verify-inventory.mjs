import {execFileSync} from 'node:child_process';
const baseline='4e069e3235ab2b99026dd39a450c1236437ac06c';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:16*1024*1024});
const old=git('ls-tree','-r','--name-only',baseline,'platforms/loki').trim().split('\n');
const current=new Set(git('ls-tree','-r','--name-only','HEAD','apps/siza').trim().split('\n'));
const missing=old.filter(p=>!current.has(p.replace('platforms/loki/','apps/siza/').replace('/src/loki.mjs','/src/siza.mjs').replace('/LokiModule.','/SizaModule.')));
console.log(JSON.stringify({baseline,originalFiles:old.length,missing},null,2));
if(!old.length||old.length!==519||missing.length)process.exitCode=1;
