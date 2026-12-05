import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createHash,generateKeyPairSync,sign } from 'node:crypto';
import { ConsoleStore } from '../console/src/server/store.ts';
import { createReleaseRepositoryHost } from '../console/src/server/release-repository-host.ts';
import { batch13RepositoryFixture } from '../console/fixtures/release-batch13.mjs';
import { emptyGovernance,validReleaseVersion,releaseChannel,canReadRelease,requireTeam,repositoryProposal,approveRepository,verifyArtifactId,provenanceStatement,publishChecks,rejectionReason,checkSupersession,checkDeprecation } from '../console/src/release-policy.ts';
import { verifiedReleaseBytes } from '../console/src/web/release-download.ts';

const a={id:'r1',projectId:'p',name:'api',version:'1.0.0',owner:'platform',digest:'a'.repeat(64),status:'draft',createdBy:'author'};
const b={...a,id:'r2',version:'2.0.0'};
const binding={id:'123',name:'fixture/api'};
const commit='b'.repeat(40), hash='c'.repeat(64);
const valid=()=>({...emptyGovernance(),artifactId:'sha256:'+hash,repository:approveRepository(repositoryProposal(binding,commit,'author'),'owner','owner')});
test('IDP-02-011 archive mismatch prevents verified bytes',async()=>{
  const data={base64:'YQ==',sha256:hash};
  assert.equal((await verifiedReleaseBytes(data,'sha256:'+hash,async()=>hash))[0],97);
  await assert.rejects(verifiedReleaseBytes(data,'sha256:'+hash,async()=> 'd'.repeat(64)));
  await assert.rejects(verifiedReleaseBytes(data,'sha256:'+'d'.repeat(64),async()=>hash));
});
test('IDP-02-013 owner must exist',()=>{assert.equal(requireTeam('owner'),'owner');assert.throws(()=>requireTeam(undefined));});
test('IDP-02-015 repository identity is exact and validated',()=>{
  assert.equal(repositoryProposal(binding,commit,'author').id,'123');
  assert.throws(()=>repositoryProposal({id:'123',name:'../api'},commit,'author'));
});
test('IDP-02-016 independent owner review',()=>{
  const r=repositoryProposal(binding,commit,'author');
  assert.throws(()=>approveRepository(r,'author','author'));
  assert.throws(()=>approveRepository(r,'other','owner'));
  assert.equal(approveRepository(r,'owner','owner').approvedBy,'owner');
});
test('IDP-02-017 exact immutable commit only',()=>{
  assert.equal(repositoryProposal(binding,commit,'author').commit,commit);
  assert.throws(()=>repositoryProposal(binding,'main','author'));
});
test('IDP-02-018 artifact identity must match archive digest',()=>{
  assert.equal(verifyArtifactId('sha256:'+hash,hash),true);
  assert.equal(verifyArtifactId(null,hash),false);
  assert.equal(verifyArtifactId('sha256:'+hash,'d'.repeat(64)),false);
});
test('IDP-02-019 provenance binds release repository commit and artifact',()=>{
  assert.equal(emptyGovernance().provenance.state,'unsigned');
  const g=valid(),s=provenanceStatement(a,g);
  assert.ok(s.includes(commit)&&s.includes(hash));
  assert.notEqual(s,provenanceStatement(b,g));
  assert.throws(()=>provenanceStatement(a,emptyGovernance()));
});
test('IDP-02-020 bounded semantic version grammar',()=>{
  for(const v of ['0.0.0','1.2.3-rc.1','123456789.0.0'])assert.equal(validReleaseVersion(v),true);
  for(const v of ['01.0.0','1.2','1.2.3+build','1.2.3-01','1.2.3-1234567890','1.2.3-a.b.c.d.e.f.g.h.i','1234567890.0.0'])assert.equal(validReleaseVersion(v),false);
});
test('IDP-02-021 channels distinguish draft stable prerelease',()=>{
  assert.equal(releaseChannel('1.0.0',false),'draft');assert.equal(releaseChannel('1.0.0',true),'stable');assert.equal(releaseChannel('1.0.0-rc.1',true),'prerelease');
});
test('IDP-02-022 private draft not visible to unrelated reader',()=>{
  assert.equal(canReadRelease(a,{id:'viewer',role:'viewer'},'owner',false),false);
  assert.equal(canReadRelease(a,{id:'author',role:'editor'},'owner',false),true);
  assert.equal(canReadRelease(a,{id:'viewer',role:'viewer'},'owner',true),true);
});
test('IDP-02-023 publish preflight fails on missing or changed owner evidence',()=>{
  assert.ok(publishChecks(valid(),'owner',true).every(c=>c.ok));
  assert.ok(!publishChecks(valid(),'new-owner',true).every(c=>c.ok));
  assert.ok(!publishChecks(emptyGovernance(),undefined,false).every(c=>c.ok));
});
test('IDP-02-024 rejection reason is bounded and blocks publish',()=>{
  assert.equal(rejectionReason(' fix evidence '),'fix evidence');
  assert.throws(()=>rejectionReason('x'.repeat(501)));
  assert.throws(()=>rejectionReason('a\nb'));
  assert.ok(!publishChecks({...valid(),rejection:'fix evidence'},'owner',true).every(c=>c.ok));
});
test('IDP-02-025 supersession is same component and published previous',()=>{
  checkSupersession(b,{...a,status:'published'});
  assert.throws(()=>checkSupersession(b,a));
  assert.throws(()=>checkSupersession(b,{...a,projectId:'other',status:'published'}));
});
test('IDP-02-026 deprecation requires direct published successor',()=>{
  checkDeprecation({...a,status:'published'},{...b,status:'published'},{...valid(),supersedes:a.id});
  assert.throws(()=>checkDeprecation({...a,status:'published'},b,{...valid(),supersedes:a.id}));
  assert.throws(()=>checkDeprecation({...a,status:'published'},{...b,status:'published'},valid()));
});

test('IDP-02-012 legacy source unavailable and governance transaction lifecycle',async()=>{
  const store=new ConsoleStore(':memory:');
  try{
    store.addProject({id:'p',name:'Project'});
    store.developerTeams.create('p',{id:'owner',role:'admin',projects:[]},{id:'platform',name:'Platform'});
    store.softwareReleases.configureRepositoryHost(batch13RepositoryFixture());
    const s=store.softwareReleases,plan={files:[{path:'index.ts',content:'export {};'}]};
    const draft={name:'api',owner:'platform',profile:'node',version:'1.0.0',digest:createHash('sha256').update(JSON.stringify(plan)).digest('hex'),fileCount:1};
    const author={id:'author',role:'editor'},owner={id:'owner',role:'admin'},operator={id:'publisher',role:'operator'},viewer={id:'viewer',role:'viewer'};
    assert.throws(()=>s.create('p','author',{...draft,owner:'missing'},plan));
    const legacy=s.create('p','author',{...draft,version:'0.0.1'});
    assert.throws(()=>s.source('p',legacy.id),/unavailable/);
    assert.throws(()=>s.operate('p',legacy.id,operator,1,'publish'),/unavailable/);
    const first=s.create('p','author',draft,plan);
    assert.equal(s.list('p',undefined,viewer).items.length,0);
    assert.throws(()=>s.source('p',first.id,viewer));
    const p=await s.proposeRepository('p',first.id,author,1,commit);
    assert.throws(()=>s.operate('p',first.id,author,p.revision,'repository-approve'));
    const r=s.operate('p',first.id,owner,p.revision,'repository-approve');
    const rejected=s.operate('p',first.id,operator,r.revision,'reject',{reason:'Fix metadata'});
    assert.equal(s.preflight('p',first.id,operator).ready,false);
    assert.throws(()=>s.operate('p',first.id,operator,rejected.revision,'publish'));
    const reopened=s.operate('p',first.id,author,rejected.revision,'reopen');
    const published=s.operate('p',first.id,operator,reopened.revision,'publish');
    assert.equal(published.channel,'stable');
    assert.equal(s.list('p',undefined,viewer).items.length,1);
    const second=s.create('p','author',{...draft,version:'2.0.0'},plan);
    const p2=await s.proposeRepository('p',second.id,author,1,commit);
    const r2=s.operate('p',second.id,owner,p2.revision,'repository-approve');
    const newer=s.operate('p',second.id,operator,r2.revision,'publish',{supersedes:first.id});
    const deprecated=s.operate('p',first.id,operator,published.revision,'deprecate',{replacement:newer.id});
    assert.equal(deprecated.governance.deprecatedBy,newer.id);
    assert.equal(deprecated.replacementVersion,'2.0.0');
    assert.equal(newer.supersedesVersion,'1.0.0');
    assert.equal(s.list('p',undefined,viewer).items.length,2);
    assert.ok(s.preflight('p',newer.id,operator).statement.includes(newer.governance.artifactId));
    assert.ok(s.history('p',first.id).items.some(e=>e.action==='reject'&&e.detail==='Fix metadata'));
  }finally{store.close();}
});
test('IDP-02-015/017/019 trusted GitHub identity and Ed25519 verification',async()=>{
  const {publicKey,privateKey}=generateKeyPairSync('ed25519');
  const requests=[];
  const send=async(url,options)=>{
    requests.push(url);assert.equal(options.redirect,'error');
    return Response.json(url.endsWith('/repositories/123')?{id:123,full_name:'fixture/api'}:{sha:commit});
  };
  const h=createReleaseRepositoryHost([{...binding,project:'p',component:'api'}],'fixture-token',
    {trusted:publicKey.export({type:'spki',format:'pem'}).toString()},send);
  assert.deepEqual(await h.resolve('p','api',commit),binding);
  await assert.rejects(h.resolve('other','api',commit));assert.equal(requests.length,2);
  const statement=provenanceStatement(a,valid()),signature=sign(null,Buffer.from(statement),privateKey).toString('base64');
  assert.equal(h.verify(statement,'trusted',signature),true);
  assert.equal(h.verify(statement+'x','trusted',signature),false);
  assert.equal(h.verify(statement,'unknown',signature),false);
});

test('team owner author can request an independent repository proposal from a trusted admin',async()=>{
  const store=new ConsoleStore(':memory:');
  try{
    store.addProject({id:'p',name:'Project'});
    store.developerTeams.create('p',{id:'owner',role:'admin',projects:[]},{id:'platform',name:'Platform'});
    store.softwareReleases.configureRepositoryHost(batch13RepositoryFixture());
    const s=store.softwareReleases,plan={files:[{path:'index.ts',content:'export {};'}]};
    const draft={name:'api',owner:'platform',profile:'node',version:'3.0.0',digest:createHash('sha256').update(JSON.stringify(plan)).digest('hex'),fileCount:1};
    const release=s.create('p','owner',draft,plan);
    const p=await s.proposeRepository('p',release.id,{id:'independent-admin',role:'admin'},release.revision,commit);
    const a=s.operate('p',release.id,{id:'owner',role:'admin'},p.revision,'repository-approve');
    assert.equal(a.governance.repository.approvedBy,'owner');
    assert.equal(s.operate('p',release.id,{id:'publisher',role:'operator'},a.revision,'publish').status,'published');
  }finally{store.close();}
});
