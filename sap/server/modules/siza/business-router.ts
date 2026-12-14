import {specialtyRouter} from './specialty-router.ts';
import { Router } from 'express';
import { isBusinessResource, businessInput, isBusinessAdmin } from '../../../shared/business.ts';
import { validName } from '../../../shared/validation.ts';
import { principal, requirePermission } from '../../identity/router.ts';
import { asyncRoute, HttpError } from '../../app/errors.ts';
import type { Repositories } from '../../db/contracts.ts';

const money = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= 1e12;
const currency = (v: unknown): v is string => typeof v === 'string' && /^[A-Z]{3}$/.test(v);
export function businessRouter(repos: Repositories) {
  const router = Router();
  router.use('/specialty',specialtyRouter(repos));
  router.get('/finance/invoices/:id/balance',asyncRoute(async(req,res)=>{if(!validName(req.params.id))throw new HttpError(400,'invalid_id');res.set('Cache-Control','no-store').json(await repos.business.invoiceBalance(principal(res),req.params.id));}));
  router.post('/finance/invoices/:id/settle',requirePermission('members'),asyncRoute(async(req,res)=>{const revision=req.body?.revision;if(!validName(req.params.id)||!Number.isSafeInteger(revision)||revision<1)throw new HttpError(400,'invalid_revision');const actor=principal(res);res.json(await repos.transaction(async()=>{const item=await repos.business.settleInvoice(actor,req.params.id,revision);await repos.identity.record(actor,'siza.invoice.settle',item.id);return item;}));}));
  router.get('/entitlements',requirePermission('members'),asyncRoute(async(_req,res)=>res.set('Cache-Control','no-store').json(await repos.business.entitlements.status(principal(res)))));
  router.post('/entitlements/plan',requirePermission('members'),asyncRoute(async(req,res)=>{const actor=principal(res);res.status(201).json(await repos.transaction(async()=>{await repos.business.fence(actor.tenantId);const plan=await repos.business.entitlements.register(actor,req.body);await repos.identity.record(actor,'siza.entitlement.plan',plan.key);return plan;}));}));
  router.post('/entitlements/sync',requirePermission('members'),asyncRoute(async(req,res)=>{const key=process.env.SAP_SIZA_ENTITLEMENT_KEY;if(!key)throw new HttpError(503,'entitlement_sync_unconfigured');const actor=principal(res);res.json(await repos.transaction(async()=>{await repos.business.fence(actor.tenantId);const result=await repos.business.entitlements.sync(actor,req.body,key);if(!result.replayed)await repos.identity.record(actor,'siza.entitlement.sync',String(result.revision));return result;}));}));
  router.get('/hrms/directory',asyncRoute(async(_req,res)=>res.set('Cache-Control','no-store').json({items:await repos.business.employeeDirectory(principal(res))})));
  router.get('/catalog',asyncRoute(async(_req,res)=>res.json({items:await repos.business.catalog(principal(res))})));
  router.get('/crm/forecast', asyncRoute(async (_req,res) => res.json({ items: await repos.business.forecast(principal(res)) })));
  router.post('/presales/proposals/:id/handoff',requirePermission('write'),asyncRoute(async(req,res)=>{
    if(!validName(req.params.id))throw new HttpError(400,'invalid_id');const actor=principal(res);
    res.json(await repos.transaction(async()=>{const result=await repos.business.handoff(actor,req.params.id);if(!result.replayed){await repos.identity.record(actor,'siza.presales.handoff',result.id);await repos.identity.record(actor,'siza.crm.won',result.opportunityId);}return result;}));
  }));
  router.get('/wfm/coverage',asyncRoute(async(req,res)=>{
    const start=req.query.start===undefined?Date.now():Number(req.query.start),end=req.query.end===undefined?start+7*86400000:Number(req.query.end);
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||end<=start||end-start>90*86400000)throw new HttpError(400,'invalid_window');
    res.json({items:await repos.business.coverage(principal(res),start,end)});
  }));
  router.get('/hrms/leave-summary',asyncRoute(async(req,res)=>{
    const year=req.query.year===undefined?new Date().getUTCFullYear():Number(req.query.year);if(!Number.isInteger(year)||year<2000||year>2100)throw new HttpError(400,'invalid_year');
    res.json({items:await repos.business.leaveSummary(principal(res),year)});
  }));
  router.post('/crm/leads/:id/convert', requirePermission('write'), asyncRoute(async (req,res) => {
    const { requestId, name, amountMinor, currency: code } = req.body ?? {};
    if (!validName(req.params.id) || !validName(requestId) || typeof name !== 'string' || !name.trim() || name.length > 256 || !money(amountMinor) || !currency(code)) throw new HttpError(400, 'invalid_conversion');
    const actor = principal(res);
    res.json(await repos.transaction(async () => { const result = await repos.business.convertLead(actor, req.params.id, { requestId, name, amountMinor, currency: code }); if (!result.replayed) await repos.identity.record(actor, 'siza.crm.convert', result.id); return result; }));
  }));
  router.post('/campaigns/:id/measure', requirePermission('write'), asyncRoute(async (req,res) => {
    const { requestId, kind, costMinor } = req.body ?? {};
    if (!validName(req.params.id) || !validName(requestId) || !['impression','click','conversion'].includes(kind) || !money(costMinor)) throw new HttpError(400, 'invalid_measurement');
    const actor = principal(res);
    res.status(202).json(await repos.transaction(async () => { const result = await repos.business.measure(actor, req.params.id, { requestId, kind, costMinor }); if (!result.replayed) await repos.identity.record(actor, 'siza.campaign.measure', result.id); return result; }));
  }));
  router.get('/campaigns/:id/measurements', asyncRoute(async (req,res) => {
    if (!validName(req.params.id)) throw new HttpError(400, 'invalid_id');
    res.json(await repos.business.campaignReport(principal(res), req.params.id));
  }));
  router.get('/:resource/report', asyncRoute(async (req,res) => {
    if (!isBusinessResource(req.params.resource)) throw new HttpError(404, 'unknown_resource');
    res.json({ items: await repos.business.report(principal(res), req.params.resource) });
  }));
  router.get('/:resource/export', asyncRoute(async (req,res) => {
    if (!isBusinessResource(req.params.resource)) throw new HttpError(404, 'unknown_resource');
    const actor = principal(res);
    if (!isBusinessAdmin(actor)) throw new HttpError(403, 'export_forbidden');
    const items = await repos.business.list(actor, req.params.resource, '', 1001);
    if (items.length > 1000) throw new HttpError(409, 'export_limit_exceeded');
    res.json({ items });
  }));
  router.get('/:resource', asyncRoute(async (req,res) => {
    const q = req.query.q ?? '';
    if (!isBusinessResource(req.params.resource) || typeof q !== 'string' || q.length > 120) throw new HttpError(400, 'invalid_query');
    res.json({ items: await repos.business.list(principal(res), req.params.resource, q) });
  }));
  router.post('/:resource', requirePermission('write'), asyncRoute(async (req,res) => {
    const resource = req.params.resource;
    if (!isBusinessResource(resource)) throw new HttpError(404, 'unknown_resource');
    const input = businessInput(resource, req.body);
    if (!input) throw new HttpError(400, 'invalid_business_data');
    const actor = principal(res);
    if(resource==='demo_requests'&&!(await repos.identity.members(actor.tenantId)).some(m=>m.active&&m.userId===input.data.presenterId))throw new HttpError(400,'invalid_presenter');
    res.status(201).json(await repos.transaction(async () => { const item = await repos.business.create(actor, resource, input); await repos.identity.record(actor, 'siza.business.' + resource + '.create', item.id); return item; }));
  }));
  router.post('/:resource/:id/change', requirePermission('write'), asyncRoute(async (req,res) => {
    const resource = req.params.resource;
    const { revision, state, input } = req.body ?? {};
    if (!isBusinessResource(resource) || !validName(req.params.id) || !Number.isSafeInteger(revision) || revision < 1 || (state === undefined && input === undefined) || (state !== undefined && (typeof state !== 'string' || input !== undefined))) throw new HttpError(400, 'invalid_change');
    const data = input === undefined ? undefined : businessInput(resource, input);
    if (data === null) throw new HttpError(400, 'invalid_business_data');
    const actor = principal(res);
    if(resource==='demo_requests'&&data&&!(await repos.identity.members(actor.tenantId)).some(m=>m.active&&m.userId===data.data.presenterId))throw new HttpError(400,'invalid_presenter');
    res.json(await repos.transaction(async () => { const item = await repos.business.change(actor, resource, req.params.id, revision, data, state); await repos.identity.record(actor, 'siza.business.' + resource + '.change', item.id); return item; }));
  }));
  return router;
}
