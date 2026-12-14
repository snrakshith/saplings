import {runWorkerLanes,type WorkerLane} from './worker-lanes.js';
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
import {createHostedNotificationOutbox} from './notification-host.js';

export type DeliveryWorkerConfiguration={
 workerId:string;runtime:RuntimeRepository;bindings:readonly {scope:RuntimeScope;domain:RuntimeDomain;driver:RuntimeDriver}[];
 websites?:{store:WebsiteStore|PostgresWebsiteRepository;bindings:readonly {scope:WebsiteScope;runner:StaticBuildRunner;storage:Pick<StorageAdapter,'get'|'put'>}[]};
 outbox?:{store:DeliveryOutbox;bindings:readonly {scope:RuntimeScope;handler:(scope:RuntimeScope,event:DeliveryEvent,signal:AbortSignal)=>Promise<void>}[]};
 /** Explicit opt-in; host supplies existing canonical inbox/outbox stores. */
 notifications?:Omit<Parameters<typeof createHostedNotificationOutbox>[0],'runtime'|'websites'>;
 close():Promise<void>|void;
};
/** Independent host process, with trusted code/configuration supplied by the operator.
 * No HTTP or browser-provided module paths. Never silently open a second persistence backend. */
export async function runDeliveryWorker(config:DeliveryWorkerConfiguration,stop:AbortSignal,pollMs=2000){
 if(!Number.isSafeInteger(pollMs)||pollMs<250||pollMs>60000)throw Error('Invalid poll interval.');
 if(config.bindings.length>100||config.bindings.some(b=>b.domain!=='flow'&&b.domain!=='altair'))throw Error('Invalid runtime worker bindings.');
 const lanes:WorkerLane[]=[];
 for(const domain of ['flow','altair'] as const){const bindings=config.bindings.filter(b=>b.domain===domain);if(bindings.length){const scheduler=runtimeScheduler(config.runtime,bindings,config.workerId);lanes.push({name:domain,tick:signal=>scheduler.tick(1,signal)});}}
 const sites=config.websites?.bindings??[];
 if(sites.length>100||new Set(sites.map(s=>JSON.stringify([s.scope.projectId,s.scope.tenantId,s.scope.environment]))).size!==sites.length)throw Error('Invalid website worker bindings.');
 if(config.outbox&&config.notifications)throw Error('Choose one delivery outbox handler configuration.');
 const outbox=config.notifications?createHostedNotificationOutbox({...config.notifications,runtime:config.runtime,websites:config.websites?.store}):config.outbox;
 const events=outbox?.bindings??[];
 if(events.length>100||new Set(events.map(b=>JSON.stringify([b.scope.projectId,b.scope.tenantId,b.scope.environment]))).size!==events.length)throw Error('Invalid outbox bindings.');
 let cursor=0,eventCursor=0;
 const websites=config.websites;
 if(sites.length&&websites)lanes.push({name:'website',async tick(signal){
  const b=sites[cursor++%sites.length]!;
  await runWebsiteJob(websites.store,b.scope,b.runner,b.storage,signal);
 }});
 if(events.length&&outbox)lanes.push({name:'outbox',async tick(signal){
  const b=events[eventCursor++%events.length]!;
  await relayDeliveryEvent(outbox.store,b.scope,b.handler,signal);
 }});
 await runWorkerLanes(lanes,stop,pollMs,name=>console.error('Delivery worker lane failed; journal retained: '+name));
}
export async function loadDeliveryHost(path:string):Promise<DeliveryWorkerConfiguration>{
 if(!isAbsolute(path))throw Error('Absolute trusted host module required.');
 const module=await import(pathToFileURL(path).href);
 if(typeof module.createDeliveryWorker!=='function')throw Error('Host module must export createDeliveryWorker.');
 return module.createDeliveryWorker();
}
