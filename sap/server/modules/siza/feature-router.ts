import {canWorkspace} from '../../../shared/workspace-access.ts';
import {courseSections} from '../../../shared/learning.ts';
import {taskQuery} from './task-query.ts';
import { Router } from 'express';
import { featureInput, findFeature, flagAttributes } from '../../../shared/siza.ts';
import { csvRows } from '../../../shared/csv.ts';
import { validName } from '../../../shared/validation.ts';
import { principal, requirePermission } from '../../identity/router.ts';
import { asyncRoute, HttpError } from '../../app/errors.ts';
import type { SizaRepository } from './workflows.ts';
import type { IdentityRepository } from '../../identity/repository.ts';

import type { Transaction } from '../../db/transaction.ts';

export function featureRouter(repo: SizaRepository, identity: IdentityRepository, transaction: Transaction): Router {
  const router = Router();
  // Historical preview records are owner/admin-only. Native Vaulta and Business APIs have finer policy.
  router.use((req, res, next) => {
    const feature = req.path.split('/')[1];
    if ((feature === 'vaulta' || feature === 'business-suite') && !['owner','admin'].includes(principal(res).role)) return next(new HttpError(403, 'use_native_workspace'));
    next();
  });
  router.get('/:feature/editorial-report',requirePermission('write'),asyncRoute(async(req,res)=>{const feature=req.params.feature;if(feature!=='cms'&&feature!=='content-studio')throw new HttpError(404,'feature_not_found');res.json(await repo.editorialReport(principal(res).tenantId,feature));}));
  router.post('/:feature/editorial-organization',requirePermission('write'),asyncRoute(async(req,res)=>{const feature=req.params.feature;if(feature!=='cms'&&feature!=='content-studio')throw new HttpError(404,'feature_not_found');const actor=principal(res);res.json(await transaction(async()=>{const result=await repo.editorialOrganization(actor,feature,req.body);await identity.record(actor,'siza.editorial.organize',feature);return result;}));}));
  router.get('/:feature/templates',requirePermission('write'),asyncRoute(async(req,res)=>{
    const feature=req.params.feature;if(feature!=='cms'&&feature!=='content-studio')throw new HttpError(404,'unknown_feature');
    res.json({items:await repo.listTemplates(principal(res).tenantId,feature)});
  }));
  router.post('/:feature/templates',requirePermission('write'),asyncRoute(async(req,res)=>{
    const feature=req.params.feature,{name,sourceId,revision}=req.body??{};
    if((feature!=='cms'&&feature!=='content-studio')||!validName(name)||!validName(sourceId)||!Number.isSafeInteger(revision)||revision<1)throw new HttpError(400,'invalid_template');
    const actor=principal(res);res.status(201).json(await transaction(async()=>{const value=await repo.saveTemplate(actor,feature,name,sourceId,revision);await identity.record(actor,'siza.template.save',value.id);return value;}));
  }));
  router.post('/:feature/templates/:id/instantiate',requirePermission('write'),asyncRoute(async(req,res)=>{
    const feature=req.params.feature,name=req.body?.name;if((feature!=='cms'&&feature!=='content-studio')||!validName(name)||!validName(req.params.id))throw new HttpError(400,'invalid_template');
    const actor=principal(res);res.status(201).json(await transaction(async()=>{const item=await repo.instantiateTemplate(actor,feature,req.params.id,name);await identity.record(actor,'siza.template.instantiate',item.id);return item;}));
  }));
  router.post('/:feature/templates/:id/remove',requirePermission('write'),asyncRoute(async(req,res)=>{
    const feature=req.params.feature;if((feature!=='cms'&&feature!=='content-studio')||!validName(req.params.id))throw new HttpError(400,'invalid_template');
    const actor=principal(res);res.json(await transaction(async()=>{const result=await repo.removeTemplate(actor,feature,req.params.id);await identity.record(actor,'siza.template.remove',req.params.id);return result;}));
  }));
  router.get('/cms/delivery/hooks',requirePermission('members'),asyncRoute(async(_req,res)=>res.json({items:await repo.delivery.list(principal(res))})));
  router.post('/cms/delivery/hooks',requirePermission('members'),asyncRoute(async(req,res)=>{const {name,events,failFirst=0}=req.body??{};if(!validName(name))throw new HttpError(400,'invalid_hook');const actor=principal(res);res.status(201).json(await transaction(async()=>{await repo.workspace.fence(actor.tenantId);const item=await repo.delivery.register(actor,name,events,failFirst);await identity.record(actor,'siza.cms.hook.register',item.id);return item;}));}));
  router.get('/cms/delivery/history',requirePermission('members'),asyncRoute(async(_req,res)=>res.json({items:await repo.delivery.history(principal(res))})));
  router.post('/cms/delivery/tick',requirePermission('members'),asyncRoute(async(_req,res)=>{const actor=principal(res);res.json(await transaction(()=>repo.delivery.tick(actor)));}));
  router.post('/cms/delivery/prune',requirePermission('members'),asyncRoute(async(_req,res)=>{const actor=principal(res);res.json(await transaction(()=>repo.delivery.prune(actor)));}));
  router.post('/cms/delivery/hooks/:id/disable',requirePermission('members'),asyncRoute(async(req,res)=>{if(!validName(req.params.id))throw new HttpError(400,'invalid_id');const actor=principal(res);res.json(await transaction(async()=>{const result=await repo.delivery.disable(actor,req.params.id);await identity.record(actor,'siza.cms.hook.disable',req.params.id);return result;}));}));
  router.post('/cms/delivery/:id/replay',requirePermission('members'),asyncRoute(async(req,res)=>{if(!validName(req.params.id))throw new HttpError(400,'invalid_id');const actor=principal(res);res.json(await transaction(async()=>{const result=await repo.delivery.replay(actor,req.params.id);await identity.record(actor,'siza.cms.delivery.replay',req.params.id);return result;}));}));
  router.get('/cms/components',requirePermission('write'),asyncRoute(async(_req,res)=>res.json({items:await repo.models.listComponents(principal(res).tenantId)})));
  router.post('/cms/components',requirePermission('members'),asyncRoute(async(req,res)=>{const actor=principal(res);res.status(201).json(await transaction(async()=>{await repo.workspace.fence(actor.tenantId);const row=await repo.models.registerComponent(actor,req.body);await identity.record(actor,'siza.cms.component.register',row.slug);return row;}));}));
  router.get('/cms/locales',requirePermission('write'),asyncRoute(async(_req,res)=>res.json({items:await repo.models.listLocales(principal(res).tenantId)})));
  router.post('/cms/locales',requirePermission('members'),asyncRoute(async(req,res)=>{const actor=principal(res);res.status(201).json(await transaction(async()=>{await repo.workspace.fence(actor.tenantId);const row=await repo.models.registerLocale(actor,req.body);await identity.record(actor,'siza.cms.locale.register',row.code);return row;}));}));
  router.get('/cms/models',requirePermission('write'),asyncRoute(async(_req,res)=>res.json({items:await repo.listModels(principal(res).tenantId)})));
  router.post('/cms/models',requirePermission('members'),asyncRoute(async(req,res)=>{const actor=principal(res);res.status(201).json(await transaction(async()=>{const row=await repo.registerModel(actor,req.body);await identity.record(actor,'siza.cms.model.register',String(req.body?.slug));return row;}));}));
  router.get('/task-master/projects',asyncRoute(async(_req,res)=>res.json({items:await repo.workspace.listProjects(principal(res))})));
  router.get('/task-master/projects/:id/board',asyncRoute(async(req,res)=>{if(!validName(req.params.id))throw new HttpError(400,'invalid_task_project');res.json(await repo.taskProjectBoard(principal(res),req.params.id));}));
  router.post('/task-master/projects',requirePermission('write'),asyncRoute(async(req,res)=>{const actor=principal(res);res.json(await transaction(async()=>{const row=await repo.saveTaskProject(actor,req.body,async id=>(await identity.members(actor.tenantId)).some(m=>m.active&&m.userId===id));await identity.record(actor,'siza.task.project.save','project');return row;}));}));
  router.get('/flags/accounts',requirePermission('members'),asyncRoute(async(req,res)=>{const {projectId='default',environment='development'}=req.query;if(!validName(projectId)||!['development','staging','production'].includes(String(environment)))throw new HttpError(400,'invalid_dcs_scope');res.json({items:await repo.workspace.listAccounts(principal(res).tenantId,projectId,String(environment))});}));
  router.post('/flags/accounts',requirePermission('members'),asyncRoute(async(req,res)=>{const actor=principal(res);res.json(await transaction(async()=>{const row=await repo.workspace.saveAccount(actor,req.body);await identity.record(actor,'siza.dcs.account.save',row.account);return row;}));}));
  router.post('/flags/:id/account-mapping',requirePermission('members'),asyncRoute(async(req,res)=>{
    const {revision,enabledAccounts,disabledAccounts}=req.body??{};
    if(!validName(req.params.id)||!Number.isSafeInteger(revision)||revision<1||![enabledAccounts,disabledAccounts].every(x=>Array.isArray(x)&&x.length<=200&&x.every(validName)&&new Set(x).size===x.length)||enabledAccounts.some((x:string)=>disabledAccounts.includes(x)))throw new HttpError(400,'invalid_account_mapping');
    const actor=principal(res);
    res.json(await transaction(async()=>{
      const record=await repo.get(actor.tenantId,'flags',req.params.id);if(!record)throw new HttpError(404,'flag_not_found');
      if(record.revision!==revision)throw new HttpError(409,'revision_conflict');
      const data={...record.data,enabledAccounts,disabledAccounts};
      if(record.data.requireRegisteredAccount===true){
        const accounts=await repo.workspace.listAccounts(actor.tenantId,String(record.data.projectId??'default'),String(record.data.environment??'development'));
        if([...enabledAccounts,...disabledAccounts].some((id:string)=>!accounts.some(a=>a.account===id)))throw new HttpError(400,'unknown_dcs_account');
      }
      const input=featureInput('flags',{name:record.name,data});if(!input)throw new HttpError(400,'invalid_account_mapping');
      const item=await repo.update(actor,'flags',record.id,revision,input);await identity.record(actor,'siza.dcs.mapping',record.id);return item;
    }));
  }));
  router.get('/:feature/:id/reviews',requirePermission('write'),asyncRoute(async(req,res)=>{const f=findFeature(req.params.feature);if(!f||!validName(req.params.id))throw new HttpError(400,'invalid_id');res.json({items:await repo.workspace.reviewsFor(principal(res).tenantId,f.id,req.params.id)});}));
  router.post('/:feature/:id/reviews',requirePermission('write'),asyncRoute(async(req,res)=>{const f=findFeature(req.params.feature),{revision,action,comment=''}=req.body??{};if(!f||!validName(req.params.id)||!Number.isSafeInteger(revision)||revision<1)throw new HttpError(400,'invalid_review');const actor=principal(res);res.json(await transaction(async()=>{const row=await repo.reviewContent(actor,f.id,req.params.id,revision,action,comment);await identity.record(actor,'siza.content.review.'+String(action),req.params.id);return row;}));}));
  router.get('/task-master/search',asyncRoute(async(req,res)=>{const actor=principal(res);res.json(await repo.taskSearch(actor.tenantId,actor.userId,taskQuery(req.query)));}));
  router.get('/task-master/board', asyncRoute(async (_req, res) => { const actor = principal(res); res.json(await repo.taskBoard(actor.tenantId, actor.userId)); }));
  router.post('/task-master/:id/favorite', asyncRoute(async (req, res) => {
    if (!validName(req.params.id) || typeof req.body?.favorite !== 'boolean') throw new HttpError(400, 'invalid_favorite');
    const actor = principal(res); await transaction(async () => { await repo.favoriteTask(actor, req.params.id, req.body.favorite); await identity.record(actor, 'siza.task.favorite', req.params.id); }); res.json({ favorite: req.body.favorite });
  }));
  router.post('/task-master/:id/duplicate', requirePermission('write'), asyncRoute(async (req, res) => {
    if (!validName(req.params.id) || !validName(req.body?.name)) throw new HttpError(400, 'invalid_task');
    const actor = principal(res); res.status(201).json(await transaction(async () => { const item = await repo.duplicateTask(actor, req.params.id, req.body.name); await identity.record(actor, 'siza.task.duplicate', item.id); return item; }));
  }));
  router.get('/:feature', asyncRoute(async (req, res) => {
    const feature = findFeature(req.params.feature);
    if (!feature) throw new HttpError(404, 'unknown_feature');
    const actor=principal(res),items=await repo.list(actor.tenantId,feature.id);
    if(feature.id==='lms'&&!canWorkspace(actor,'LMS','write')){res.json({items:items.filter(x=>x.state==='published').map(x=>({...x,data:{lessons:courseSections(x.data).map(s=>s.title),enrollmentApproval:x.data.enrollmentApproval===true}}))});return;}
    res.json({items:feature.id==='forma'&&!canWorkspace(actor,'Forma','write')?items.filter(x=>x.state==='published'):items});
  }));
  router.get('/forma/:id',asyncRoute(async(req,res)=>{const actor=principal(res);if(!validName(req.params.id))throw new HttpError(400,'invalid_id');const item=await repo.get(actor.tenantId,'forma',req.params.id);if(!item||!canWorkspace(actor,'Forma','write')&&item.state!=='published')throw new HttpError(404,'record_not_found');res.json(item);}));
  router.post('/:feature', requirePermission('write'), asyncRoute(async (req, res) => {
    const feature = findFeature(req.params.feature);
    if (!feature) throw new HttpError(404, 'unknown_feature');
    const input = featureInput(feature.id, req.body);
    if (!input) throw new HttpError(400, 'invalid_feature_input');
    const actor = principal(res);
    if (feature.id === 'task-master' && input.data.assigneeId !== undefined && !(await identity.members(actor.tenantId)).some(m => m.userId === input.data.assigneeId && m.active)) throw new HttpError(400, 'invalid_assignee');
    const item = await transaction(async () => {
      const changed = await repo.create(actor, feature.id, input);
      await identity.record(actor, 'siza.' + feature.id + '.create', changed.id);
      return changed;
    });
    res.status(201).json(item);
  }));
  router.post('/:feature/:id/transition', requirePermission('write'), asyncRoute(async (req, res) => {
    const feature = findFeature(req.params.feature);
    const { revision, state } = req.body ?? {};
    if (!feature || !validName(req.params.id) || !Number.isSafeInteger(revision) || revision < 1 || typeof state !== 'string') throw new HttpError(400, 'invalid_transition');
    const actor = principal(res);
    const item = await transaction(async () => {
      const changed = await repo.transition(actor, feature.id, req.params.id, revision, state);
      await identity.record(actor, 'siza.' + feature.id + '.transition', changed.id);
      return changed;
    });
    res.json(item);
  }));
  router.post('/:feature/:id/update', requirePermission('write'), asyncRoute(async (req, res) => {
    const feature = findFeature(req.params.feature);
    const revision = req.body?.revision;
    if (!feature || !validName(req.params.id) || !Number.isSafeInteger(revision) || revision < 1) throw new HttpError(400, 'invalid_revision');
    const input = featureInput(feature.id, req.body);
    if (!input) throw new HttpError(400, 'invalid_feature_input');
    const actor = principal(res);
    if (feature.id === 'task-master' && input.data.assigneeId !== undefined && !(await identity.members(actor.tenantId)).some(m => m.userId === input.data.assigneeId && m.active)) throw new HttpError(400, 'invalid_assignee');
    const item = await transaction(async () => {
      const changed = await repo.update(actor, feature.id, req.params.id, revision, input);
      await identity.record(actor, 'siza.' + feature.id + '.update', changed.id);
      return changed;
    });
    res.json(item);
  }));
  router.post('/flags/by-name/evaluate',asyncRoute(async(req,res)=>{
    const {name,account,projectId='default',environment='development',attributes={}}=req.body??{},context=flagAttributes(attributes);
    if(!validName(name)||!validName(account)||!validName(projectId)||!['development','staging','production'].includes(environment)||!context)throw new HttpError(400,'invalid_flag_query');
    const tenantId=principal(res).tenantId,flag=await repo.flagByName(tenantId,name,projectId,environment);
    if(!flag)throw new HttpError(404,'flag_not_found');
    res.set('Cache-Control','no-store').json({id:flag.id,revision:flag.revision,enabled:await repo.evaluateScoped(tenantId,flag,account,context)});
  }));
  router.get('/flags/:id/evaluate', asyncRoute(async (req, res) => {
    if (!validName(req.params.id) || !validName(req.query.account)) throw new HttpError(400, 'invalid_flag_query');
    res.json(await repo.evaluate(principal(res).tenantId, req.params.id, req.query.account));
  }));
  router.post('/flags/:id/evaluate', asyncRoute(async (req,res)=>{
    const {account,attributes={}}=req.body??{};
    const context=flagAttributes(attributes);
    if(!validName(req.params.id)||!validName(account)||!context)throw new HttpError(400,'invalid_flag_query');
    res.json(await repo.evaluate(principal(res).tenantId,req.params.id,account,context));
  }));
  router.post('/:feature/:id/restore',requirePermission('write'),asyncRoute(async(req,res)=>{
    const feature=findFeature(req.params.feature),{revision,expectedRevision}=req.body??{};
    if(!feature||!['cms','content-studio','forma'].includes(feature.id)||!validName(req.params.id)||!Number.isSafeInteger(revision)||revision<1||!Number.isSafeInteger(expectedRevision)||revision>=expectedRevision)throw new HttpError(400,'invalid_restore_revision');
    const actor=principal(res);
    res.json(await transaction(async()=>{
      const previous=await repo.historicalRevision(actor.tenantId,feature.id,req.params.id,revision);
      if(!previous)throw new HttpError(404,'revision_not_found');
      const input=featureInput(feature.id,{name:previous.name,data:previous.data});if(!input)throw new HttpError(409,'historical_record_invalid');
      const item=await repo.update(actor,feature.id,req.params.id,expectedRevision,input);
      await identity.record(actor,'siza.'+feature.id+'.restore',item.id+':'+revision+':'+item.revision);return item;
    }));
  }));
  router.get('/:feature/:id/history', requirePermission('write'), asyncRoute(async (req, res) => {
    const feature = findFeature(req.params.feature);
    if (!feature || !validName(req.params.id)) throw new HttpError(400, 'invalid_id');
    res.json({ items: await repo.history(principal(res).tenantId, feature.id, req.params.id) });
  }));
  router.get('/forma/:id/stats', requirePermission('write'), asyncRoute(async (req, res) => {
    if (!validName(req.params.id)) throw new HttpError(400, 'invalid_id');
    res.json(await repo.stats(principal(res).tenantId, req.params.id));
  }));
  router.get('/task-master/:id/comments', asyncRoute(async (req, res) => {
    if (!validName(req.params.id)) throw new HttpError(400, 'invalid_id');
    res.json({ items: await repo.comments(principal(res).tenantId, req.params.id) });
  }));
  router.post('/task-master/:id/comments', requirePermission('write'), asyncRoute(async (req, res) => {
    const body = req.body?.body;
    if (!validName(req.params.id) || typeof body !== 'string' || !body.trim() || body.length > 4000) throw new HttpError(400, 'invalid_comment');
    const actor = principal(res);
    res.status(201).json(await transaction(async () => { const result = await repo.addComment(actor, req.params.id, body); await identity.record(actor, 'siza.task.comment', result.id); return result; }));
  }));
  router.post('/forma/:id/submit', asyncRoute(async (req, res) => {
    const answers: unknown = req.body?.answers;
    const revision=req.body?.revision;
    if(revision!==undefined&&(!Number.isSafeInteger(revision)||revision<1))throw new HttpError(400,'invalid_revision');
    if (!validName(req.params.id) || !Array.isArray(answers) || answers.length > 200 || !answers.every((x) => typeof x === 'string' && x.length <= 10000 || x&&typeof x==='object'&&!Array.isArray(x)&&typeof x.questionId==='string'&&x.questionId.length<=100&&Object.keys(x).every(k=>['questionId','value'].includes(k)))) throw new HttpError(400, 'invalid_answers');
    const actor = principal(res);
    res.status(201).json(await transaction(async () => {
      const result = await repo.submit(actor, req.params.id, answers,false,revision);
      await identity.record(actor, 'siza.forma.submit', result.id);
      return result;
    }));
  }));
  router.get('/forma/:id/submissions', requirePermission('write'), asyncRoute(async (req, res) => {
    if (!validName(req.params.id)) throw new HttpError(400, 'invalid_id');
    res.json({ items: await repo.submissions(principal(res).tenantId, req.params.id) });
  }));
  router.get('/forma/:id/response-review',requirePermission('write'),asyncRoute(async(req,res)=>{
    const {after='',revision,responseId}=req.query;
    if(!validName(req.params.id)||(after!==''&&!validName(after))||(responseId!==undefined&&!validName(responseId))||(revision!==undefined&&(typeof revision!=='string'||!/^\d+$/.test(revision)||!Number.isSafeInteger(Number(revision))||Number(revision)<1)))throw new HttpError(400,'invalid_response_filter');
    res.set('Cache-Control','no-store').json(await repo.reviewResponses(principal(res).tenantId,req.params.id,String(after),25,revision===undefined?undefined:Number(revision),responseId===undefined?undefined:String(responseId)));
  }));
  router.get('/forma/:id/export-keyed',requirePermission('write'),asyncRoute(async(req,res)=>{
    if(!validName(req.params.id))throw new HttpError(400,'invalid_id');
    const after=req.query.after??'';if(after!==''&&!validName(after))throw new HttpError(400,'invalid_cursor');
    const page=await repo.reviewResponses(principal(res).tenantId,req.params.id,String(after),25);
    if(page.items.some(x=>!x.snapshotAvailable))throw new HttpError(409,'publication_history_unavailable');
    res.set('Cache-Control','no-store').json({count:page.items.length,nextCursor:page.nextCursor,csv:csvRows([['response_id','form_revision','submitted_at','question_id','question_label','value'],...page.items.flatMap(row=>row.questions.map(q=>[row.id,String(row.formRevision),row.at,q.id,q.label,q.value]))])});
  }));
  router.get('/forma/:id/export', requirePermission('write'), asyncRoute(async (req,res)=>{
    if(!validName(req.params.id))throw new HttpError(400,'invalid_id');
    const after=req.query.after??'';
    if(after!==''&&!validName(after))throw new HttpError(400,'invalid_cursor');
    const page=await repo.responsePage(principal(res).tenantId,req.params.id,after as string,100);
    res.json({count:page.items.length,limit:100,nextCursor:page.nextCursor,csv:csvRows([['response_id','form_revision','submitted_at','answers_json'],...page.items.map(row=>[row.id,row.formRevision,row.at,JSON.stringify(row.answers)])])});
  }));
  router.post('/lms/:id/learn', asyncRoute(async (req, res) => {
    const lesson = req.body?.lesson,revision=req.body?.revision,sectionId=req.body?.sectionId;
    if (!validName(req.params.id) || !Number.isSafeInteger(lesson) || lesson < 0||revision!==undefined&&(!Number.isSafeInteger(revision)||revision<1)||sectionId!==undefined&&!validName(sectionId)) throw new HttpError(400, 'invalid_lesson');
    const actor = principal(res);
    res.json(await transaction(async () => {
      const result = await repo.learn(actor, req.params.id, lesson,revision,sectionId);
      await identity.record(actor, 'siza.lms.learn', req.params.id);
      return result;
    }));
  }));
  return router;
}
