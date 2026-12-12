import {isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createWebsiteHealthProbe} from './website-health.js';
const path=process.env.SAPLINGS_WEBSITE_HEALTH_MODULE??'';
if(!isAbsolute(path))throw Error('Absolute trusted health module required.');
const host=await import(pathToFileURL(path).href);
if(typeof host.createHealthConfiguration!=='function')throw Error('Health module must export createHealthConfiguration.');
const config=await host.createHealthConfiguration(),controller=new AbortController();
for(const signal of ['SIGTERM','SIGINT'] as const)process.once(signal,()=>controller.abort());
try{
 const probe=createWebsiteHealthProbe(config);
 for(const binding of config.bindings){
  if(controller.signal.aborted){process.exitCode=1;break;}
  const result=await probe(binding.scope,binding.domain,controller.signal);
  console.log(JSON.stringify({scope:binding.scope,domain:binding.domain,...result}));
  if(result.status!=='verified')process.exitCode=1;
 }
}finally{await config.close?.();}
