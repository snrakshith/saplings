import {Router} from 'express';
import {eventScope,jsonObject,validName} from '../../../shared/validation.ts';
import {principal,requirePermission} from '../../identity/router.ts';
import {asyncRoute,HttpError} from '../../app/errors.ts';
import type {Repositories} from '../../db/contracts.ts';
import {flagInput} from './flags.ts';
export function pulseFlagsRouter(repos:Repositories){
 const r=Router();
 r.get('/',asyncRoute(async(req,res)=>{const scope=eventScope(req.query);if(!scope)throw new HttpError(400,'invalid_scope');res.json({items:await repos.pulseFlags.list(principal(res).tenantId,scope)});}));
 r.post('/',requirePermission('write'),asyncRoute(async(req,res)=>{const scope=eventScope(req.body),input=flagInput(req.body?.flag),expected=req.body?.expectedVersion;if(!scope||!input||!Number.isSafeInteger(expected)||expected<0)throw new HttpError(400,'invalid_flag');const actor=principal(res);res.json(await repos.transaction(async()=>{const flag=await repos.pulseFlags.save(actor.tenantId,scope,input,expected);await repos.identity.record(actor,'pulse.flag.save',flag.key);return flag;}));}));
 r.get('/history',asyncRoute(async(req,res)=>{const scope=eventScope(req.query),key=req.query.key;if(!scope||!validName(key))throw new HttpError(400,'invalid_flag');res.json(await repos.pulseFlags.lifecycle(principal(res).tenantId,scope,key));}));
 r.post('/lifecycle',requirePermission('members'),asyncRoute(async(req,res)=>{const scope=eventScope(req.body),{key,expectedVersion,action,sourceVersion}=req.body??{};if(!scope||!validName(key)||!Number.isSafeInteger(expectedVersion)||expectedVersion<1||!['archive','restore'].includes(action)||action==='restore'&&(!Number.isSafeInteger(sourceVersion)||sourceVersion<1))throw new HttpError(400,'invalid_flag_lifecycle');const actor=principal(res);res.json(await repos.transaction(async()=>{const row=await repos.pulseFlags.transition(actor.tenantId,scope,key,expectedVersion,action,sourceVersion);await repos.identity.record(actor,'pulse.flag.'+action,key);return row;}));}));
 r.post('/evaluate',asyncRoute(async(req,res)=>{const scope=eventScope(req.body);const {key,distinctId,attributes={}}=req.body??{};if(!scope||!validName(key)||typeof distinctId!=='string'||!distinctId.trim()||distinctId.length>200||!jsonObject(attributes))throw new HttpError(400,'invalid_evaluation');res.json(await repos.pulseFlags.evaluate(principal(res).tenantId,scope,key,distinctId,attributes));}));
 return r;
}
