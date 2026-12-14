import {isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {awsWebsiteRunner,createAwsWebsiteProvider} from './aws-website.js';
import {createWebsiteAwsDispatch} from './aws-website-journal.js';
import {activateWebsiteDomain,invalidateWebsiteDomain} from './aws-website-workflow.js';
const path=process.env.SAPLINGS_WEBSITE_AWS_MODULE??'';
if(!isAbsolute(path))throw Error('Absolute reviewed AWS website host module required.');
const host=await import(pathToFileURL(path).href);
if(typeof host.createWebsiteAwsConfiguration!=='function')throw Error('Host module must export createWebsiteAwsConfiguration.');
const config=await host.createWebsiteAwsConfiguration(),controller=new AbortController();
for(const signal of ['SIGTERM','SIGINT'] as const)process.once(signal,()=>controller.abort());
try{
 if(!Array.isArray(config.operations)||config.operations.length<1||config.operations.length>100)throw Error('Reviewed operations required.');
 const provider=createAwsWebsiteProvider({bindings:config.bindings,run:awsWebsiteRunner(config.binary),authorize:config.authorize,verifyOwnership:config.verifyOwnership,dispatch:createWebsiteAwsDispatch(config.journal,config.authorize)});
 for(const item of config.operations){
  if(controller.signal.aborted)throw Error('Cancelled.');
  const input={scope:item.scope,domain:item.domain,operationId:item.operationId,signal:controller.signal};
  if(item.action==='activate'){
   const result=await activateWebsiteDomain(provider,input,item.certificateArn);
   console.log(JSON.stringify({scope:item.scope,domain:item.domain,operationId:item.operationId,...result}));
   if(result.status!=='configured')process.exitCode=1;
  }else if(item.action==='invalidate'){
   const result=await invalidateWebsiteDomain(provider,input);
   console.log(JSON.stringify({scope:item.scope,domain:item.domain,operationId:item.operationId,...result}));
   if(!result.completed)process.exitCode=1;
  }else throw Error('Unknown reviewed AWS website operation.');
 }
}finally{await config.close?.();}
