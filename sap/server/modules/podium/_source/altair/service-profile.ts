import type {AltairServiceProfileInput,AltairServiceProfile} from '@saplings/types/delivery';
import {InputError,object} from '../input.js';
const slug=/^[a-z][a-z0-9-]{0,39}$/;
const repository=/^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,99}$/;
export function altairServiceInput(raw:unknown):AltairServiceProfileInput{
 const r=object(raw);
 if(Object.keys(r).some(k=>!['id','name','repository'].includes(k))||typeof r.id!=='string'||!slug.test(r.id)||typeof r.name!=='string'||!r.name.trim()||r.name.length>100||/[\x00-\x1f\x7f]/.test(r.name)||typeof r.repository!=='string'||!repository.test(r.repository))throw new InputError('Invalid Altair service profile.');
 return {id:r.id,name:r.name.trim(),repository:r.repository.toLowerCase()};
}
export function decodeAltairService(r:Record<string,unknown>):AltairServiceProfile{
 const p=altairServiceInput(typeof r.profile==='string'?JSON.parse(r.profile):r.profile);
 const createdAt=Number(r.created_at);
 if(!Number.isSafeInteger(createdAt)||createdAt<0||typeof r.created_by!=='string'||!r.created_by||r.created_by.length>200)throw new InputError('Invalid stored service profile.',500);
 return {...p,createdAt,createdBy:r.created_by};
}
export function sameAltairService(a:AltairServiceProfile,b:AltairServiceProfileInput){return a.id===b.id&&a.name===b.name&&a.repository===b.repository;}
export const sqliteAltairServiceSchema=`
CREATE TABLE IF NOT EXISTS podium_altair_services(
 project_id TEXT NOT NULL,tenant_id TEXT NOT NULL,environment TEXT NOT NULL CHECK(environment IN ('development','staging','production','test')),
 id TEXT NOT NULL,profile TEXT NOT NULL CHECK(json_valid(profile) AND COALESCE(json_extract(profile,'$.id')=id,0)),created_at INTEGER NOT NULL,created_by TEXT NOT NULL,
 PRIMARY KEY(project_id,tenant_id,environment,id),FOREIGN KEY(project_id,tenant_id) REFERENCES tenants(project_id,id) ON DELETE CASCADE
) STRICT;
CREATE TRIGGER IF NOT EXISTS podium_altair_service_immutable BEFORE UPDATE ON podium_altair_services BEGIN SELECT RAISE(ABORT,'Altair service identity is immutable'); END;
`;
