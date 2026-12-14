import {Router} from 'express';
import rateLimit from 'express-rate-limit';
import {validName} from '../../../shared/validation.ts';
import {environments} from '../../../shared/contracts.ts';
import type {Environment} from '../../../shared/contracts.ts';
import {flagAttributes} from '../../../shared/siza.ts';
import {principal} from '../../identity/router.ts';
import {asyncRoute,HttpError} from '../../app/errors.ts';
import type {Repositories} from '../../db/contracts.ts';
export function sdkAdminRouter(repos:Repositories){
 const router=Router();
 router.use((_req,res,next)=>{if(!['owner','admin'].includes(principal(res).role))return next(new HttpError(403,'forbidden'));next();});
 router.get('/keys',asyncRoute(async(_req,res)=>res.json({items:await repos.sdkKeys.list(principal(res))})));
 router.post('/keys',asyncRoute(async(req,res)=>{
  const {name,environment,days,projectId='default'}=req.body??{};
  if(!validName(name)||!validName(projectId)||!environments.some(e=>e===environment)||!Number.isInteger(days)||days<1||days>90)throw new HttpError(400,'invalid_key');
  const actor=principal(res);res.status(201).json(await repos.transaction(async()=>{const key=await repos.sdkKeys.issue(actor,name,environment as Environment,days,projectId);await repos.identity.record(actor,'siza.sdk.issue',key.id);return key;}));
 }));
 router.post('/keys/:id/revoke',asyncRoute(async(req,res)=>{if(!validName(req.params.id))throw new HttpError(400,'invalid_id');const actor=principal(res);res.json(await repos.transaction(async()=>{const result=await repos.sdkKeys.revoke(actor,req.params.id);await repos.identity.record(actor,'siza.sdk.revoke',req.params.id);return result;}));}));
 return router;
}
export function sdkPublicRouter(repos:Repositories){
 const router=Router();
 router.use(rateLimit({windowMs:60000,limit:60,standardHeaders:'draft-7',legacyHeaders:false}));
 router.use((req,res,next)=>{
  res.set('Cache-Control','no-store');const match=/^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.get('authorization')??'');
  if(!match)return next(new HttpError(401,'invalid_sdk_key'));
  void repos.sdkKeys.resolve(match[1]).then(async key=>{if(!key||!(await repos.identity.tenantStatus(key.tenantId)).active)throw new HttpError(401,'invalid_sdk_key');res.locals.sdk=key;next();}).catch(next);
 });
 router.get('/config/:name',asyncRoute(async(req,res)=>{
  if(!validName(req.params.name))throw new HttpError(400,'invalid_name');
  const key=res.locals.sdk as {tenantId:string;environment:Environment;projectId?:string};
  const value=await repos.configs.latest(key.tenantId,req.params.name,key.environment,key.projectId??'default');
  if(!value)throw new HttpError(404,'not_found');res.json(value);
 }));
 router.post('/flags/by-name/evaluate',asyncRoute(async(req,res)=>{
  const {name,account,attributes={}}=req.body??{},context=flagAttributes(attributes);
  if(!validName(name)||!validName(account)||!context)throw new HttpError(400,'invalid_flag_query');
  const key=res.locals.sdk as {tenantId:string;environment:Environment;projectId?:string};
  const flag=await repos.siza.flagByName(key.tenantId,name,key.projectId??'default',key.environment);
  if(!flag)throw new HttpError(404,'not_found');
  res.json({enabled:await repos.siza.evaluateScoped(key.tenantId,flag,account,context),revision:flag.revision});
 }));
 router.post('/flags/:id/evaluate',asyncRoute(async(req,res)=>{
  const {account,attributes={}}=req.body??{},context=flagAttributes(attributes);
  if(!validName(req.params.id)||!validName(account)||!context)throw new HttpError(400,'invalid_flag_query');
  const key=res.locals.sdk as {tenantId:string;environment:Environment;projectId?:string};
  const flag=await repos.siza.get(key.tenantId,'flags',req.params.id);
  if(!flag||(flag.data.environment??'development')!==key.environment||(flag.data.projectId??'default')!==(key.projectId??'default'))throw new HttpError(404,'not_found');
  res.json({enabled:await repos.siza.evaluateScoped(key.tenantId,flag,account,context),revision:flag.revision});
 }));
 return router;
}
