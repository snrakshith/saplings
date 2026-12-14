import { Router, type Response } from 'express';
import {unavailableOtaRollout,type OtaRolloutPort} from '../flow/ota-rollout-port.js';
import { publicRuntimeOperation,publicRuntimePlan,publicWebsiteInventory,publicWebsiteRelease } from '../delivery/public-views.js';
import {readDeliveryDiagnostics,type DeliveryDiagnosticsReader} from '../delivery/provider-diagnostics.js';
import {readDeliveryObservation,type DeliveryObservationReader} from '../delivery/provider-observation.js';
import {inventoryQuery} from '../delivery/runtime-inventory.js';
import type { RuntimeRepository } from '../delivery/runtime-repository.js';
import {reconcileRuntimeOperation} from '../delivery/runtime-reconcile.js';
import type {ReconciliationRouter,ReconciliationProfile} from '../delivery/reconciliation-router.js';
import {emptyPostgresHealth,readPostgresHealth,type PostgresHealthReader} from '../altair/postgres-health-view.js';
import { runtimePlan, databaseOfferings, containerPreview, scheduledJobPreview, ecsPreview, databasePreview } from '../delivery/runtime-plans.js';
import { runtimeDomain } from '../../shared/runtime-operations.js';
import { verifyDomainOwnership } from '../flow/website-domain.js';
import type { WebsiteRepository } from '../delivery/website-repository.js';
import type { WebsiteScope } from '../../shared/website-delivery.js';

import { isEnvironment } from '../../environments.js';
import type { DeliveryPlatform } from '../../shared/delivery-platform.js';
import type { DraftRepository } from '../draft-repository.js';
import { trackRequest } from '../hosting-security.js';
import { InputError, object } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import { environmentAllowed, scopeForProject } from '../middleware/operator-policy.js';

export function deliveryPlatformRoutes(store: DraftRepository, websites?: WebsiteRepository, operations?: RuntimeRepository, postgresHealth?:PostgresHealthReader,reconciliation?:ReconciliationRouter,observation?:DeliveryObservationReader,diagnostics?:DeliveryDiagnosticsReader,otaRollout?:OtaRolloutPort) {
  async function authorize(scope: WebsiteScope, res: Response, roles?: string[]) {
    const actor = scopeForProject(currentOperator(res), scope.projectId);
    if (!isEnvironment(scope.environment)) throw new InputError('Unknown environment.',404);
    if (actor.machinePrincipal || actor.id.startsWith('emergency:') ||
        (actor.role !== 'admin' && !actor.projects.includes(scope.projectId)) ||
        !environmentAllowed(actor, scope.environment) || (roles && !roles.includes(actor.role)))
      throw new InputError('Forbidden.',403);
    await store.tenant(scope.projectId,scope.tenantId);
    return actor;
  }
  function repository() {
    if (!websites) throw new InputError('Website store unavailable.',503);
    return websites;
  }
  const router = Router();
  router.get('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform', (req, res) =>
    trackRequest(req, async () => {
      const { projectId, tenantId, environment } = req.params;
      if (!isEnvironment(environment)) throw new InputError('Unknown environment.', 404);
      await authorize({projectId,tenantId,environment},res);
      const result: DeliveryPlatform = {
        projectId, tenantId, environment,
        flow: [
          { name: 'Mobile builds and releases', status: 'integration-pending' },
          { name: 'OTA updates', status: 'integration-pending' },
          { name: 'Website deployment', status: 'integration-pending' },
          { name: 'Backend deployment', status: 'integration-pending' },
        ],
        altair: [
          { name: 'PostgreSQL', status: 'integration-pending' },
          { name: 'MongoDB', status: 'integration-pending' },
          { name: 'Valkey', status: 'planned' },
          { name: 'Kafka', status: 'integration-pending' },
          { name: 'Scheduled jobs', status: 'integration-pending' },
        ],
      };
      res.json(result);
    }),
  );
  router.get('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/websites', (req,res) => trackRequest(req, async () => {
    await authorize(req.params,res);
    res.json(publicWebsiteInventory(await repository().inventory(req.params,req.query)));
  }));
  router.post('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/websites', (req,res) => trackRequest(req, async () => {
    const actor = await authorize(req.params,res,['admin','editor']);
    const body = object(req.body);
    if (Object.keys(body).length !== 2 || !Object.hasOwn(body,'idempotencyKey') || !Object.hasOwn(body,'plan'))
      throw new InputError('Provide an idempotency key and build plan.');
    res.status(202).json(publicWebsiteRelease(await repository().request(req.params,actor.id,body.idempotencyKey,body.plan)));
  }));
  router.get('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/websites/:releaseId', (req,res) => trackRequest(req, async () => {
    await authorize(req.params,res);
    if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(req.params.releaseId))throw new InputError('Release not found.',404);
    res.json(publicWebsiteRelease(await repository().getRelease(req.params,req.params.releaseId)));
  }));
  router.get('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/websites/:releaseId/history', (req,res) => trackRequest(req, async () => {
    await authorize(req.params,res);
    res.json(await repository().history(req.params,req.params.releaseId));
  }));
  router.get('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/websites/previews/:preview',(req,res)=>trackRequest(req,async()=>{
    await authorize(req.params,res);res.json(await repository().preview(req.params,req.params.preview));
  }));
  router.post('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/websites/previews/:preview/retire',(req,res)=>trackRequest(req,async()=>{
    await authorize(req.params,res,['admin','operator']);
    if(Object.keys(object(req.body)).length)throw new InputError('No retirement payload expected.');
    res.json(await repository().retirePreview(req.params,req.params.preview));
  }));
  router.post('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/websites/:releaseId/select', (req,res) => trackRequest(req, async () => {
    const actor=await authorize(req.params,res,['admin','operator']);
    const body=object(req.body);
    if(Object.keys(body).length!==1||typeof body.revision!=='number'||!Number.isSafeInteger(body.revision)||body.revision<0)throw new InputError('Provide current target revision.');
    const release=await repository().getRelease(req.params,req.params.releaseId);
    if(!release.artifactPrefix||!release.manifest)throw new InputError('Verified artifact receipt required.',409);
    res.json(release.plan.preview===null?await repository().selectRelease(req.params,req.params.releaseId,body.revision,actor.id):await repository().selectPreview(req.params,req.params.releaseId,body.revision,actor.id));
  }));
  router.post('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/websites/:releaseId/approve', (req,res) => trackRequest(req, async () => {
    const actor = await authorize(req.params,res,['admin','operator']);
    if (Object.keys(object(req.body)).length) throw new InputError('No approval payload expected.');
    res.json(publicWebsiteRelease(await repository().approve(req.params,req.params.releaseId,actor.id)));
  }));
  router.post('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/websites/domains', (req,res) => trackRequest(req, async () => {
    await authorize(req.params,res,['admin','editor']);
    const body=object(req.body);
    if(Object.keys(body).length!==1)throw new InputError('Provide a domain only.');
    res.status(201).json(await repository().requestDomain(req.params,body.domain));
  }));
  router.post('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/websites/domains/verify', (req,res) => trackRequest(req, async () => {
    await authorize(req.params,res,['admin','operator']);
    const body=object(req.body);
    if(Object.keys(body).length!==1)throw new InputError('Provide a domain only.');
    res.json(await repository().verifyDomain(req.params,body.domain,verifyDomainOwnership));
  }));
  function runtimeRepository() {
    if(!operations)throw new InputError('Runtime operation store unavailable.',503);return operations;
  }
  function domain(value:string){if(value!=='flow'&&value!=='altair')throw new InputError('Unknown runtime domain.',404);return value;}
  router.get('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/runtime/:domain', (req,res)=>trackRequest(req,async()=>{
    await authorize(req.params,res);
    const selected=domain(req.params.domain);
    const repository=runtimeRepository();
    const query=inventoryQuery(selected,req.query);
    if(query.resourceId){const resource=await repository.get(req.params,'altair',query.resourceId);if(resource.plan.kind!=='database')throw new InputError('Database not found.',404);}
    if(Object.keys(req.query).length){
      if(!repository.page)throw new InputError('Paged inventory unavailable.',503);
      const page=await repository.page(req.params,selected,query.input);
      res.json({...page,operations:page.operations.map(publicRuntimeOperation),summary:await repository.summary(req.params,selected),offerings:selected==='altair'?databaseOfferings:[]});
    }else if(repository.page){
      const page=await repository.page(req.params,selected,{});
      res.json({...page,operations:page.operations.map(publicRuntimeOperation),summary:await repository.summary(req.params,selected),offerings:selected==='altair'?databaseOfferings:[]});
    }else res.json({operations:(await repository.list(req.params,selected)).map(publicRuntimeOperation),summary:await repository.summary(req.params,selected),offerings:selected==='altair'?databaseOfferings:[]});
  }));
  router.get('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/runtime/:domain/observations',(req,res)=>trackRequest(req,async()=>{
    await authorize(req.params,res);
    const selected=domain(req.params.domain);
    if(Object.keys(req.query).length)throw new InputError('No observation query expected.');
    const view=await readDeliveryObservation(observation,req.params,selected,runtimeRepository());
    await authorize(req.params,res);
    res.json(view);
  }));
  router.get('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/runtime/:domain/dashboard',(req,res)=>trackRequest(req,async()=>{
    await authorize(req.params,res);
    const repository=runtimeRepository(),selected=domain(req.params.domain);
    if(!repository.dashboard)throw new InputError('Dashboard unavailable.',503);
    res.json(await repository.dashboard(req.params,selected));
  }));
  router.get('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/runtime/flow/profiles',(req,res)=>trackRequest(req,async()=>{
    await authorize(req.params,res);const repository=runtimeRepository();
    if(!repository.mobileProfiles)throw new InputError('Mobile profiles unavailable.',503);
    res.json(await repository.mobileProfiles(req.params));
  }));
  router.post('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/runtime/flow/profiles',(req,res)=>trackRequest(req,async()=>{
    const actor=await authorize(req.params,res,['admin','editor']),repository=runtimeRepository();
    if(!repository.createMobileProfile)throw new InputError('Mobile profiles unavailable.',503);
    res.status(201).json(await repository.createMobileProfile(req.params,actor.id,req.body));
  }));
  router.get('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/runtime/altair/services',(req,res)=>trackRequest(req,async()=>{
    await authorize(req.params,res);const repository=runtimeRepository();
    if(!repository.altairServices)throw new InputError('Altair services unavailable.',503);
    res.json(await repository.altairServices(req.params));
  }));
  router.post('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/runtime/altair/services',(req,res)=>trackRequest(req,async()=>{
    const actor=await authorize(req.params,res,['admin','editor']),repository=runtimeRepository();
    if(!repository.createAltairService)throw new InputError('Altair services unavailable.',503);
    res.status(201).json(await repository.createAltairService(req.params,actor.id,req.body));
  }));
  router.get('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/runtime/flow/:id/rollout',(req,res)=>trackRequest(req,async()=>{
    await authorize(req.params,res);
    if(Object.keys(req.query).length)throw new InputError('No rollout query expected.');
    const operation=await runtimeRepository().get(req.params,'flow',req.params.id);
    if(operation.plan.kind!=='mobile'||operation.plan.spec.releaseKind!=='ota')throw new InputError('OTA release not found.',404);
    const view=otaRollout&&['development','test'].includes(req.params.environment)?await otaRollout.view(req.params,operation):unavailableOtaRollout();
    await authorize(req.params,res);res.json(view);
  }));
  router.post('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/runtime/flow/:id/rollout',(req,res)=>trackRequest(req,async()=>{
    const actor=await authorize(req.params,res,['admin','operator']),body=object(req.body);
    if(Object.keys(body).length!==2||typeof body.revision!=='number'||!Number.isSafeInteger(body.revision)||body.revision<0||typeof body.percent!=='number'||!Number.isSafeInteger(body.percent)||body.percent<0||body.percent>100)throw new InputError('Provide selection revision and rollout percentage.');
    const operation=await runtimeRepository().get(req.params,'flow',req.params.id);
    if(operation.plan.kind!=='mobile'||operation.plan.spec.releaseKind!=='ota')throw new InputError('OTA release not found.',404);
    if(!otaRollout||!['development','test'].includes(req.params.environment))throw new InputError('OTA rollout host unavailable.',503);
    if(operation.status!=='succeeded'||operation.requestedBy===actor.id)throw new InputError('Independent operator and successful release required.',409);
    res.json(await otaRollout.select(req.params,operation,actor.id,body.revision,body.percent,async()=>{const current=await authorize(req.params,res,['admin','operator']);if(current.id!==actor.id)throw new InputError('Actor changed.',403);}));
  }));
  // Scoped direct lookup is independent of the bounded recent inventory window.
  router.get('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/runtime/:domain/:id',(req,res)=>trackRequest(req,async()=>{
    await authorize(req.params,res);
    if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(req.params.id))throw new InputError('Operation not found.',404);
    res.json(publicRuntimeOperation(await runtimeRepository().get(req.params,domain(req.params.domain),req.params.id)));
  }));
  router.post('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/runtime/:domain', (req,res)=>trackRequest(req,async()=>{
    const actor=await authorize(req.params,res,['admin','editor']);
    const body=object(req.body);
    if(Object.keys(body).length!==2||!Object.hasOwn(body,'idempotencyKey')||!Object.hasOwn(body,'plan'))throw new InputError('Provide plan and idempotency key.');
    res.status(202).json(publicRuntimeOperation(await runtimeRepository().request(req.params,domain(req.params.domain),actor.id,body.idempotencyKey,body.plan)));
  }));
  router.post('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/runtime/:domain/preview', (req,res)=>trackRequest(req,async()=>{
    await authorize(req.params,res,['admin','editor']);
    const plan=runtimePlan(req.body,req.params);
    if(runtimeDomain(plan.kind)!==domain(req.params.domain))throw new InputError('Wrong domain.');
    const rendered=plan.kind==='container'?(plan.spec.target==='ecs'?ecsPreview(req.params,plan):req.params.environment!=='test'?containerPreview(req.params,plan):null):plan.kind==='database'?databasePreview(req.params,plan):plan.kind==='scheduled-job'?scheduledJobPreview(req.params,plan):null;
    res.json({plan:publicRuntimePlan(plan),rendered,applied:false});
  }));
  router.get('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/runtime/altair/:id/health',(req,res)=>trackRequest(req,async()=>{
    await authorize(req.params,res);
    if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(req.params.id))throw new InputError('Operation not found.',404);
    const repository=runtimeRepository(),operation=await repository.get(req.params,'altair',req.params.id);
    if(operation.plan.kind!=='database'||operation.plan.spec.engine!=='postgres')throw new InputError('PostgreSQL operation not found.',404);
    const view=await readPostgresHealth(postgresHealth,req.params,operation);
    // Do not present stale evidence when a concurrent revision or authorization changes.
    await authorize(req.params,res);
    const current=await repository.get(req.params,'altair',operation.id);
    res.json(current.revision===operation.revision&&current.status===operation.status?view:emptyPostgresHealth('unknown'));
  }));
  router.get('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/runtime/:domain/:id/diagnostics',(req,res)=>trackRequest(req,async()=>{
    await authorize(req.params,res);
    if(Object.keys(req.query).length)throw new InputError('No diagnostics query expected.');
    if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(req.params.id))throw new InputError('Operation not found.',404);
    const selected=domain(req.params.domain),repository=runtimeRepository(),operation=await repository.get(req.params,selected,req.params.id);
    const view=await readDeliveryDiagnostics(diagnostics,req.params,operation);
    await authorize(req.params,res);
    const latest=await repository.get(req.params,selected,operation.id);
    res.json(latest.revision===operation.revision?view:{state:'unknown',mode:null,observedAt:null,events:[]});
  }));
  router.get('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/runtime/:domain/:id/history',(req,res)=>trackRequest(req,async()=>{
    await authorize(req.params,res);res.json(await runtimeRepository().history(req.params,domain(req.params.domain),req.params.id));
  }));
  // Trusted provider-specific read-only observers. Client may supply only the revision.
  router.post('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/runtime/:domain/:id/reconcile',(req,res)=>trackRequest(req,async()=>{
    const actor=await authorize(req.params,res,['admin','operator']),selected=domain(req.params.domain);
    const body=object(req.body);
    if(Object.keys(body).length!==1||typeof body.revision!=='number'||!Number.isSafeInteger(body.revision)||body.revision<1)throw new InputError('Provide current revision.');
    if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(req.params.id))throw new InputError('Operation not found.',404);
    const repository=runtimeRepository(),operation=await repository.get(req.params,selected,req.params.id);
    if(operation.status!=='unknown'||operation.revision!==body.revision||operation.requestedBy===actor.id)
      throw new InputError('Current unknown operation and independent operator required.',409);
    // Preserve the existing PostgreSQL health profile. An explicitly configured
    // provider profile takes precedence; no fallback after a negative observation.
    let profile:ReconciliationProfile|undefined=reconciliation?.profile(operation);
    if(!profile&&postgresHealth&&selected==='altair'&&operation.plan.kind==='database'&&operation.plan.spec.engine==='postgres'){
      const reader=postgresHealth;
      profile={async authorize(){return true;},async observe(scope,op,signal){
        const observed=await reader(scope,op,signal);
        return !signal.aborted&&observed.state==='ready'&&observed.nativeObserved&&observed.tls&&observed.writable&&
          observed.readyInstances===observed.instances&&observed.instances===(op.plan.spec.plan==='critical'?3:op.plan.spec.plan==='standard'?2:1)&&
          Number.isSafeInteger(observed.storageGiB)&&observed.storageGiB===op.plan.spec.storageGiB&&observed.streamingReplicas>=observed.instances-1?'verified-success':'unknown';
      }};
    }
    if(!profile)throw new InputError('Provider observation is not configured.',503);
    const observer=profile;
    const settled=await reconcileRuntimeOperation(repository,req.params,selected,operation,actor.id,{
      async authorize(scope,op,actorId){return (await authorize(scope,res,['admin','operator'])).id===actorId&&op.requestedBy!==actorId&&await observer.authorize(scope,op,actorId);},
      observe:(scope,op,signal)=>observer.observe(scope,op,signal),
    });
    if(!settled)throw new InputError('Provider outcome remains unknown. No operation was redispatched.',409);
    res.json(publicRuntimeOperation(settled));
  }));
  router.post('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/runtime/:domain/:id/:action',(req,res)=>trackRequest(req,async()=>{
    const actor=await authorize(req.params,res,['admin','operator']);
    const action=req.params.action;
    if(action!=='approve'&&action!=='cancel')throw new InputError('Unknown transition.',404);
    const body=object(req.body);if(Object.keys(body).length!==1||!Object.hasOwn(body,'revision'))throw new InputError('Provide current revision.');
    res.json(publicRuntimeOperation(await runtimeRepository().transition(req.params,domain(req.params.domain),req.params.id,body.revision,actor.id,action)));
  }));
  return router;
}
