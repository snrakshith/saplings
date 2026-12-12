import {setTimeout as delay} from 'node:timers/promises';
import {isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import type {RuntimeRepository} from './runtime-repository.js';
import type {RuntimeScope,RuntimeDomain} from '../../shared/runtime-operations.js';
import type {RuntimeDriver} from './runtime-worker.js';
import {relayDeliveryEvent,type DeliveryOutbox,type DeliveryEvent} from './outbox.js';
import {runtimeScheduler} from './runtime-scheduler.js';
import type {StorageAdapter} from '@saplings/sdk';
import type {WebsiteScope} from '../../shared/website-delivery.js';
import {runWebsiteJob,type StaticBuildRunner} from '../flow/website-worker.js';
import type {WebsiteStore} from '../flow/website-store.js';
import type {PostgresWebsiteRepository} from '../persistence/postgres/postgres-website-repository.js';

export type DeliveryWorkerConfiguration={
 workerId:string;runtime:RuntimeRepository;bindings:readonly {scope:RuntimeScope;domain:RuntimeDomain;driver:RuntimeDriver}[];
 websites?:{store:WebsiteStore|PostgresWebsiteRepository;bindings:readonly {scope:WebsiteScope;runner:StaticBuildRunner;storage:Pick<StorageAdapter,'get'|'put'>}[]};
 outbox?:{store:DeliveryOutbox;bindings:readonly {scope:RuntimeScope;handler:(scope:RuntimeScope,event:DeliveryEvent,signal:AbortSignal)=>Promise<void>}[]};
 close():Promise<void>|void;
};
/** Independent host process, with trusted code/configuration supplied by the operator.
 * No HTTP or browser-provided module paths. Never silently open a second persistence backend. */
export async function runDeliveryWorker(config:DeliveryWorkerConfiguration,stop:AbortSignal,pollMs=2000){
 if(!Number.isSafeInteger(pollMs)||pollMs<250||pollMs>60000)throw Error('Invalid poll interval.');
 const scheduler=config.bindings.length?runtimeScheduler(config.runtime,config.bindings,config.workerId):null;
 const sites=config.websites?.bindings??[];
 if(sites.length>100||new Set(sites.map(s=>JSON.stringify([s.scope.projectId,s.scope.tenantId,s.scope.environment]))).size!==sites.length)throw Error('Invalid website worker bindings.');
 const events=config.outbox?.bindings??[];
 if(events.length>100||new Set(events.map(b=>JSON.stringify([b.scope.projectId,b.scope.tenantId,b.scope.environment]))).size!==events.length)throw Error('Invalid outbox bindings.');
 if(!scheduler&&!sites.length&&!events.length)throw Error('No configured delivery work.');
 let cursor=0,eventCursor=0;
 while(!stop.aborted){
  if(scheduler)await scheduler.tick(1,stop);
  if(sites.length&&!stop.aborted&&config.websites){
   const b=sites[cursor++%sites.length]!;
   try{await runWebsiteJob(config.websites.store,b.scope,b.runner,b.storage,stop);}
   catch{console.error('Website worker operation failed; journal retained.');}
  }
  if(events.length&&!stop.aborted&&config.outbox){const b=events[eventCursor++%events.length]!;try{await relayDeliveryEvent(config.outbox.store,b.scope,b.handler,stop);}catch{console.error('Delivery outbox relay failed; event retained.');}}
  try{await delay(pollMs,undefined,{signal:stop});}catch(e){if(!stop.aborted)throw e;}
 }
}
export async function loadDeliveryHost(path:string):Promise<DeliveryWorkerConfiguration>{
 if(!isAbsolute(path))throw Error('Absolute trusted host module required.');
 const module=await import(pathToFileURL(path).href);
 if(typeof module.createDeliveryWorker!=='function')throw Error('Host module must export createDeliveryWorker.');
 return module.createDeliveryWorker();
}
