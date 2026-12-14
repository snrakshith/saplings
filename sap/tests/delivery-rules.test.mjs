import test from 'node:test';import assert from 'node:assert/strict';
import {runtimePlan} from '../server/modules/podium/delivery/runtime-plans.ts';
import {runtimeReservations,enforceRuntimeQuota} from '../server/modules/podium/delivery/runtime-quota.ts';
import {websitePlan,artifactManifest} from '../server/modules/podium/delivery/website-plan.ts';
import {taskQuery,matchesTask} from '../server/modules/siza/task-query.ts';
const scope={tenantId:'a',projectId:'p',environment:'development'};
test('original deployment plans, static artifact and quota rules',()=>{const p=runtimePlan({kind:'database',name:'data',spec:{engine:'mongodb',plan:'dev'}},scope);assert.equal(runtimeReservations([{id:'a',plan:p,status:'proposed'}]).storageGiB,11);assert.throws(()=>runtimePlan({kind:'container',name:'api',spec:{image:'latest',port:3000,target:'eks',runtime:'node'}},scope));assert.throws(()=>websitePlan({repository:'a/b',commit:'a'.repeat(40),framework:'static',secrets:{TOKEN:'secret:key'}}));assert.equal(artifactManifest([{path:'index.html',bytes:10,sha256:'a'.repeat(64)}]).files.length,1);assert.throws(()=>artifactManifest([{path:'../index.html',bytes:10,sha256:'a'.repeat(64)}]));});
test('task query uses literal search and scoped favorites',()=>{const row={id:'a',name:'test .*',data:{dueAt:'2026-01-01',category:'work'},state:'todo'};assert.equal(matchesTask(row,taskQuery({search:'.*',favorite:'true'}),new Set(['a'])),true);assert.equal(matchesTask(row,taskQuery({search:'^test'}),new Set()),false);assert.throws(()=>taskQuery({status:'unknown'}));});
