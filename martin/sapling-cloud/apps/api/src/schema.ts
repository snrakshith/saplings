import {pgTable,uuid,text,jsonb,timestamp,integer,index,uniqueIndex,varchar,boolean} from 'drizzle-orm/pg-core';
export const resources=pgTable('cloud_resources',{
 id:uuid('id').primaryKey().defaultRandom(),tenantId:text('tenant_id').notNull(),projectId:text('project_id').notNull(),
 capability:text('capability').notNull(),kind:text('kind').notNull(),name:text('name').notNull(),
 spec:jsonb('spec').$type<Record<string,unknown>>().notNull(),status:text('status').notNull().default('requested'),
 generation:integer('generation').notNull().default(1),createdAt:timestamp('created_at',{withTimezone:true}).defaultNow().notNull(),
 updatedAt:timestamp('updated_at',{withTimezone:true}).defaultNow().notNull()
},t=>[index('resources_scope_idx').on(t.tenantId,t.projectId,t.capability),uniqueIndex('resources_name_idx').on(t.tenantId,t.projectId,t.capability,t.kind,t.name)]);
export const operations=pgTable('cloud_operations',{
 id:uuid('id').primaryKey().defaultRandom(),tenantId:text('tenant_id').notNull(),resourceId:uuid('resource_id'),action:text('action').notNull(),state:text('state').notNull().default('queued'),detail:jsonb('detail').$type<Record<string,unknown>>().notNull().default({}),createdAt:timestamp('created_at',{withTimezone:true}).defaultNow().notNull()
});
export const audit=pgTable('cloud_audit',{
 id:uuid('id').primaryKey().defaultRandom(),tenantId:text('tenant_id').notNull(),actor:text('actor').notNull(),action:text('action').notNull(),resourceId:uuid('resource_id'),data:jsonb('data').$type<Record<string,unknown>>().notNull().default({}),createdAt:timestamp('created_at',{withTimezone:true}).defaultNow().notNull()
});

// Platform service tables (IdentityOS, DocumentOS, AuditOS, GatewayOS).
const id=()=>uuid('id').defaultRandom().primaryKey();const created=()=>timestamp('created_at',{withTimezone:true}).defaultNow().notNull();
export const tenants=pgTable('tenants',{id:id(),name:varchar('name',{length:200}).notNull(),createdAt:created()});
export const users=pgTable('users',{id:id(),tenantId:uuid('tenant_id').notNull().references(()=>tenants.id),email:varchar('email',{length:320}).notNull(),passwordHash:text('password_hash').notNull(),role:varchar('role',{length:40}).notNull().default('member'),disabled:boolean('disabled').notNull().default(false),createdAt:created()},t=>[uniqueIndex('user_email_tenant').on(t.tenantId,t.email)]);
export const sessions=pgTable('sessions',{id:id(),userId:uuid('user_id').notNull().references(()=>users.id),tenantId:uuid('tenant_id').notNull(),revoked:boolean('revoked').notNull().default(false),expiresAt:timestamp('expires_at',{withTimezone:true}).notNull(),createdAt:created()});
export const documents=pgTable('documents',{id:id(),tenantId:uuid('tenant_id').notNull(),ownerId:uuid('owner_id').notNull(),name:text('name').notNull(),mime:text('mime').notNull(),metadata:jsonb('metadata').$type<Record<string,unknown>>().notNull().default({}),version:integer('version').notNull().default(0),retentionUntil:timestamp('retention_until',{withTimezone:true}),deleted:boolean('deleted').notNull().default(false),createdAt:created()});
export const documentVersions=pgTable('document_versions',{id:id(),documentId:uuid('document_id').notNull().references(()=>documents.id),tenantId:uuid('tenant_id').notNull(),version:integer('version').notNull(),objectKey:text('object_key').notNull(),sha256:varchar('sha256',{length:64}),createdAt:created()},t=>[uniqueIndex('document_version_unique').on(t.documentId,t.version)]);
export const auditEvents=pgTable('audit_events',{id:id(),tenantId:uuid('tenant_id').notNull(),actorId:uuid('actor_id'),action:text('action').notNull(),resource:text('resource').notNull(),payload:jsonb('payload').notNull(),prevHash:text('prev_hash').notNull(),hash:text('hash').notNull(),createdAt:created()});
export const apiKeys=pgTable('api_keys',{id:id(),tenantId:uuid('tenant_id').notNull(),name:text('name').notNull(),keyHash:text('key_hash').notNull().unique(),scopes:text('scopes').array().notNull(),revoked:boolean('revoked').notNull().default(false),createdAt:created()});
export const routes=pgTable('gateway_routes',{id:id(),tenantId:uuid('tenant_id').notNull(),path:text('path').notNull(),target:text('target').notNull(),createdAt:created()},t=>[uniqueIndex('route_tenant_path').on(t.tenantId,t.path)]);
