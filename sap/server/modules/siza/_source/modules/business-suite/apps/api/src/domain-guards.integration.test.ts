import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Pool} from 'pg';
import {drizzle} from 'drizzle-orm/node-postgres';
import {guardDomainMutation,lockOrganization} from './domain-guards.js';
const url=process.env.SIZA_TEST_DATABASE_URL;
test('workforce shift requires active employee, availability and no approved leave; timesheet reconciles completed entries',{skip:!url},async()=>{
 const schema='siza_wfm_'+randomUUID().replaceAll('-',''),admin=new Pool({connectionString:url});
 let pool:Pool|undefined;
 try{
 await admin.query('CREATE SCHEMA '+schema);
 pool=new Pool({connectionString:url,options:'-c search_path='+schema});
 await pool.query(`
 CREATE TABLE organizations(id uuid PRIMARY KEY);
 CREATE TABLE employees(id uuid PRIMARY KEY,organization_id uuid NOT NULL,status text NOT NULL);
 CREATE TABLE leave_requests(id uuid PRIMARY KEY,organization_id uuid NOT NULL,employee_id text NOT NULL,status text,start_date text,end_date text,metadata jsonb);
 CREATE TABLE workforce_availability(id uuid PRIMARY KEY,organization_id varchar NOT NULL,status text,data jsonb);
 CREATE TABLE workforce_shifts(id uuid PRIMARY KEY,organization_id varchar NOT NULL,status text,data jsonb);
 CREATE TABLE time_entries(id uuid PRIMARY KEY,organization_id varchar NOT NULL,status text,data jsonb);
 CREATE TABLE timesheets(id uuid PRIMARY KEY,organization_id varchar NOT NULL,status text,data jsonb);
 `);
 const org=randomUUID(),employeeId=randomUUID(),shiftId=randomUUID(),startAt='2026-12-11T09:00:00Z',endAt='2026-12-11T17:00:00Z';
 const db=drizzle(pool);await pool.query('INSERT INTO organizations VALUES($1)',[org]);await pool.query("INSERT INTO employees VALUES($1,$2,'active')",[employeeId,org]);
 const shift={employeeId,startAt,endAt};
 const invoke=(resource:string,data:Record<string,unknown>,status='draft')=>db.transaction(async tx=>{await lockOrganization(tx,org);await guardDomainMutation(tx,org,resource,null,data,status);});
 await assert.rejects(invoke('workforce_shifts',shift),/availability/);
 await pool.query("INSERT INTO workforce_availability VALUES($1,$2,'active',$3)",[randomUUID(),org,shift]);
 await invoke('workforce_shifts',shift);
 const leave=randomUUID();await pool.query("INSERT INTO leave_requests(id,organization_id,employee_id,status,start_date,end_date) VALUES($1,$2,$3,'approved','2026-12-11','2026-12-11')",[leave,org,employeeId]);
 await assert.rejects(invoke('workforce_shifts',shift),/leave conflicts/);
 await pool.query('DELETE FROM leave_requests WHERE id=$1',[leave]);
 await pool.query("INSERT INTO workforce_shifts VALUES($1,$2,'approved',$3)",[shiftId,org,shift]);
 await assert.rejects(invoke('workforce_shifts',shift),/overlapping schedule/);
 await pool.query("INSERT INTO time_entries VALUES($1,$2,'completed',$3)",[randomUUID(),org,{...shift,shiftId,breakMinutes:60}]);
 await assert.rejects(invoke('timesheets',{...shift,minutes:480},'approved'),/match completed time entries/);
 await invoke('timesheets',{...shift,minutes:420},'approved');
 }finally{if(pool)await pool.end();await admin.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');await admin.end();}
});
