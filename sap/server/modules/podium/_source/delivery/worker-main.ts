import {loadDeliveryHost,runDeliveryWorker} from './worker-host.js';
const controller=new AbortController();
for(const signal of ['SIGTERM','SIGINT'] as const)process.once(signal,()=>controller.abort());
const config=await loadDeliveryHost(process.env.SAPLINGS_DELIVERY_WORKER_MODULE??'');
try{await runDeliveryWorker(config,controller.signal);}
finally{await config.close();}
