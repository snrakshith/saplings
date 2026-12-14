import test from 'node:test';
import assert from 'node:assert/strict';
import {assessScorecardEvidence,selectScorecardObservation,scorecardStatus,scorecardControls} from '../server/modules/podium/scorecard-assessment.ts';
test('original scorecard evidence remains conservative',()=>{
 const evidence={id:'one',observedAt:100,expiresAt:300,value:80,artifactDigest:'a'.repeat(64)};
 const base={rule:{threshold:70,maxAgeMs:100,control:'test'},evidence,ambiguous:false,now:150,from:0,trusted:true,direction:'min'};
 assert.equal(assessScorecardEvidence(base),'passed');
 assert.equal(assessScorecardEvidence({...base,trusted:false}),'untrusted');
 assert.equal(assessScorecardEvidence({...base,now:301}),'stale');
 assert.equal(assessScorecardEvidence({...base,evidence:null,ambiguous:true}),'unknown');
 assert.equal(assessScorecardEvidence({...base,rule:{...base.rule,threshold:90,exception:{expiresAt:200}}}),'excepted');
 assert.equal(selectScorecardObservation([evidence,{...evidence,id:'two'}]).ambiguous,true);
 assert.equal(scorecardStatus([{status:'passed'},{status:'excepted'}]),'unknown');
 assert.equal(scorecardControls([{rule:base.rule,status:'passed',evidence}])[0].evidenceId,'one');
});
