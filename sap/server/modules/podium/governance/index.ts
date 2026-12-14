import type {Db} from 'mongodb';
import {GovernanceTeams} from './teams.ts';
import {GovernanceStorage} from './storage.ts';
import {Scorecards} from './scorecards.ts';
export class PodiumGovernance{
 readonly teams:GovernanceTeams;readonly storage:GovernanceStorage;readonly scorecards:Scorecards;
 constructor(db:Db){this.teams=new GovernanceTeams(db);this.storage=new GovernanceStorage(db);this.scorecards=new Scorecards(db);}
 async initialize(){await Promise.all([this.teams.initialize(),this.storage.initialize(),this.scorecards.initialize()]);}
}
