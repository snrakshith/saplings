import test from 'node:test';
import assert from 'node:assert/strict';
import {mobileProfileInput,decodeMobileProfile,sameMobileProfile,requireMobileProfile,sqliteMobileProfileSchema} from '../dist/server/flow/mobile-project-profile.js';
import {runtimeDashboard} from '../dist/server/delivery/runtime-dashboard.js';
import {DatabaseSync} from 'node:sqlite';
const raw={id:'app',name:' App ',repository:'Owner/Repo',framework:'expo',androidApplicationId:'com.example.app'};
test('mobile profile canonicalization, exact release binding and input rejection',()=>{
 const profile=mobileProfileInput(raw),saved=decodeMobileProfile({profile:JSON.stringify(profile),created_at:100,created_by:'editor'});
 assert.equal(profile.name,'App');assert.equal(profile.repository,'owner/repo');assert.ok(sameMobileProfile(saved,profile));
 const plan={kind:'mobile',name:'app',spec:{profileId:'app',repository:'owner/repo',framework:'expo',androidApplicationId:'com.example.app'}};
 assert.doesNotThrow(()=>requireMobileProfile(plan,saved));
 assert.throws(()=>requireMobileProfile(plan,null));assert.throws(()=>requireMobileProfile({...plan,spec:{...plan.spec,androidApplicationId:'com.foreign.app'}},saved));
 assert.throws(()=>mobileProfileInput({...raw,repository:'https://github.com/owner/repo'}));assert.throws(()=>mobileProfileInput({...raw,androidApplicationId:'bad/id'}));assert.throws(()=>mobileProfileInput({...raw,token:'credential'}));
});
test('profile schema enforces tenant foreign key, scope uniqueness and immutable records',()=>{
 const db=new DatabaseSync(':memory:');try{
 db.exec("PRAGMA foreign_keys=ON; CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');"+sqliteMobileProfileSchema);
 const input=mobileProfileInput(raw),put=db.prepare('INSERT INTO podium_mobile_profiles VALUES(?,?,?,?,?,?,?)');
 put.run('alpha','one','staging','app',JSON.stringify(input),100,'editor');
 put.run('alpha','two','staging','app',JSON.stringify(input),100,'editor');
 assert.throws(()=>put.run('alpha','one','staging','app',JSON.stringify(input),100,'editor'));
 assert.throws(()=>put.run('alpha','missing','staging','app',JSON.stringify(input),100,'editor'));
 assert.throws(()=>db.exec("UPDATE podium_mobile_profiles SET created_by='other'"),/immutable/);
 }finally{db.close();}
});
test('dashboard projection is bounded, domain checked and excludes unapproved fields',()=>{
 const event={id:'00000000-0000-0000-0000-000000000001',kind:'mobile',name:'app',revision:1,status:'proposed',actor:'editor',at:100,secret:'not-public'};
 const result=runtimeDashboard('flow',[{kind:'mobile',status:'proposed',count:'3'}],[event]);
 assert.equal(result.counts[0].count,3);assert.equal(result.activity[0].operationId,event.id);assert.equal(JSON.stringify(result).includes('not-public'),false);
 assert.throws(()=>runtimeDashboard('altair',[],[event]));assert.throws(()=>runtimeDashboard('flow',[],Array(101).fill(event)));
});
