import { createHttpInstrumentation, createObservability } from '@saplings/observability';
import type { Request, RequestHandler } from 'express';
import type { LiveProvisioning } from './projects/provisioning/live.js';
import type { ScmProvider } from './projects/provisioning/github.js';
import type { TenantRuntimeProvider } from './runtime-tenant.js';

const telemetry = createObservability({
  serviceName: 'saplings-console',
  write: (line) => {
    process.stdout.write(line);
  },
});
const routes = new Set([
  '/session',
  '/auth/login',
  '/auth/callback',
  '/auth/logout',
  '/auth/status',
  '/console-audit',
  '/projects',
  '/project-provisioning/options',
  '/project-provisioning/preview',
  '/project-provisioning/mock-pipeline',
  '/project-provisioning/operations',
  '/project-provisioning/operations/:id/advance',
  '/project-provisioning/operations/:id/ci-evidence',
  '/health/live',
  '/health/ready',
  '/projects/:projectId/tenants/:tenantId/environments/:environment/runtime-tenant',
]);
export const consoleTracing: RequestHandler = createHttpInstrumentation<Request>({
  telemetry,
  metricPrefix: 'console.http',
  logEvent: 'console.http.completed',
  route: (req) =>
    typeof req.route?.path === 'string' && routes.has(req.route.path) ? req.route.path : undefined,
  trustIncomingTrace: false,
});

export function traceTenantProvider(provider: TenantRuntimeProvider): TenantRuntimeProvider {
  const run = <T>(
    operation: 'status' | 'provision' | 'transition' | 'history',
    work: () => Promise<T>,
  ) =>
    telemetry.withSpan('console.tenant-provider.' + operation, async (span) => {
      span.setAttribute('provider.mode', provider.mode === 'live' ? 'live' : 'mock');
      return work();
    });
  return {
    mode: provider.mode,
    regions: provider.regions,
    ...(provider.configured && { configured: provider.configured.bind(provider) }),
    ...(provider.offboarding && { offboarding: provider.offboarding.bind(provider) }),
    status: (...args) => run('status', () => provider.status(...args)),
    provision: (...args) => run('provision', () => provider.provision(...args)),
    transition: (...args) => run('transition', () => provider.transition(...args)),
    ...(provider.history && {
      history: (...args: Parameters<NonNullable<TenantRuntimeProvider['history']>>) =>
        run('history', () => provider.history!(...args)),
    }),
  };
}

/** Fixed provider name, never a URL, credential, scope identifier or request payload. */
export function traceServiceRequest(work: () => Promise<Response>) {
  return telemetry.withSpan('console.application-service.request', async (span) => {
    const response = await work();
    span.setAttribute('http.response.status_code', response.status);
    return response;
  });
}

/** Register observable gauges against the existing OpenTelemetry meter.
 * Values reflect persisted bounded operation history, not process-local increments.
 * Callback removal precedes DB close and avoids retaining the store after shutdown.
 */
export function registerProvisioningMetrics(live:LiveProvisioning,mock:LiveProvisioning){
 const gauge=telemetry.meter.createObservableGauge('console.provisioning.operations',{description:'Persisted operations by state'});
 const age=telemetry.meter.createObservableGauge('console.provisioning.queue.oldest_age',{unit:'ms'});
 const attempts=telemetry.meter.createObservableGauge('console.provisioning.retained_attempts',{description:'Retry and uncertain attempt counts in retained history'});
 const collect=(observe:(instrument:typeof gauge,value:number,labels:Record<string,string>)=>void)=>{
   for(const [mode,engine] of [['live',live],['mock',mock]] as const){
     const sample=engine.metricSnapshot();
     for(const [state,count] of Object.entries(sample.counts))observe(gauge,count,{mode,state});
     observe(age,sample.oldestQueuedAgeMs,{mode});
     for(const [kind,value] of [['retry',sample.retries],['uncertain',sample.uncertainAttempts],['governance_uncertain',sample.policyFailures]] as const)
       observe(attempts,value,{mode,kind});
   }
 };
 const callback:Parameters<typeof telemetry.meter.addBatchObservableCallback>[0]=(result)=>{
   // An unavailable DB is not a zero-count success signal.
   try{collect((instrument,value,labels)=>result.observe(instrument,value,labels));}catch{void telemetry.log({level:'warn',event:'console.provisioning.metrics.unavailable'});}
 };
 telemetry.meter.addBatchObservableCallback(callback,[gauge,age,attempts]);
 return ()=>telemetry.meter.removeBatchObservableCallback(callback,[gauge,age,attempts]);
}

const provisioningCalls=telemetry.meter.createCounter('console.provisioning.provider.calls');
const provisioningLatency=telemetry.meter.createHistogram('console.provisioning.provider.duration',{unit:'ms'});

/** Fixed operation and mode labels; no payloads, repository names or credentials in spans. */
export function traceScmProvider(provider:ScmProvider,mode:'live'|'mock'):ScmProvider {
 const run=<T>(name:string,work:()=>Promise<T>)=>telemetry.withSpan('console.project-provisioning.'+name,async span=>{
   span.setAttribute('provider.mode',mode);
   const start=Date.now();let outcome='succeeded';
   try{return await work();}catch(error){outcome='failed';throw error;}finally{
     const attributes={mode,operation:name,outcome};
     provisioningCalls.add(1,attributes);provisioningLatency.record(Date.now()-start,attributes);
   }
 });
 return {
   ...(provider.qualificationBlockers&&{qualificationBlockers:provider.qualificationBlockers.bind(provider)}),
   ...(provider.sourceBlockers&&{sourceBlockers:provider.sourceBlockers.bind(provider)}),
   ...(provider.repositoryEvidence&&{repositoryEvidence:(...args:Parameters<NonNullable<ScmProvider['repositoryEvidence']>>)=>run('repository-evidence',()=>provider.repositoryEvidence!(...args))}),
   create:(...args)=>run('create',()=>provider.create(...args)),
   publish:(...args)=>run('publish',()=>provider.publish(...args)),
   verify:(...args)=>run('verify',()=>provider.verify(...args)),
   govern:(...args)=>run('govern',()=>provider.govern(...args)),
   verifyPolicy:(...args)=>run('verify-policy',()=>provider.verifyPolicy(...args)),
   ...(provider.readiness&&{readiness:(...args:Parameters<NonNullable<ScmProvider['readiness']>>)=>run('readiness',()=>provider.readiness!(...args))}),
   ...(provider.availability&&{availability:(...args:Parameters<NonNullable<ScmProvider['availability']>>)=>run('availability',()=>provider.availability!(...args))}),
   ...(provider.inspect&&{inspect:(...args:Parameters<NonNullable<ScmProvider['inspect']>>)=>run('inspect',()=>provider.inspect!(...args))}),
   ...(provider.ciEvidence&&{ciEvidence:(...args:Parameters<NonNullable<ScmProvider['ciEvidence']>>)=>run('ci-evidence',()=>provider.ciEvidence!(...args))})
 };
}
