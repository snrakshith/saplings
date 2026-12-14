import {isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createImageBuildPipeline,type ImageBuildHost,type ImageBuildRequest} from './container-image.js';
const path=process.env.SAPLINGS_CONTAINER_BUILD_MODULE??'';
if(!isAbsolute(path))throw Error('Absolute reviewed container build host module required.');
const module=await import(pathToFileURL(path).href);
if(typeof module.createContainerBuildConfiguration!=='function')throw Error('Invalid container build host.');
const config=await module.createContainerBuildConfiguration() as {host:ImageBuildHost;requests:readonly ImageBuildRequest[];close?:()=>Promise<void>};
const controller=new AbortController();
for(const signal of ['SIGTERM','SIGINT'] as const)process.once(signal,()=>controller.abort());
try{
 if(!Array.isArray(config.requests)||!config.requests.length||config.requests.length>100)throw Error('Reviewed build requests required.');
 const publish=createImageBuildPipeline(config.host);
 for(const request of config.requests){
  const result=await publish({...request,signal:controller.signal});
  console.log(JSON.stringify({buildId:result.evidence.operationId,image:result.image,status:'verified'}));
 }
}finally{await config.close?.();}
