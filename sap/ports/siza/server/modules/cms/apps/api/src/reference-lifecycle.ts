import {sql,type SQL} from 'drizzle-orm';
type Tx={execute:(query:SQL)=>Promise<{rows:unknown[]}>};
export async function lockReferenceGraph(tx:Tx,organizationId:string){
 await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${organizationId}),hashtext('cms-reference-graph'))`);
}
/** Inspect the declared relation fields of current drafts, immutable published snapshots and reusable templates.
 * Call under the tenant graph lock; source and target scopes are both tenant-bound.
 * Historical revisions are intentionally not blockers: restore revalidates the current graph.
 */
export async function hasIncomingRelations(tx:Tx,organizationId:string,model:string,id:string,publishedOnly:boolean){
 const rows=await tx.execute(sql`
 WITH documents AS (
  SELECT e.data AS document,m.fields FROM cms_entries e JOIN cms_models m ON m.organization_id=e.organization_id AND m.slug=e.model
  WHERE e.organization_id=${organizationId}::uuid AND NOT e.archived AND e.id<>${id}::uuid AND NOT ${publishedOnly}
  UNION ALL
  SELECT e.published_data AS document,m.fields FROM cms_entries e JOIN cms_models m ON m.organization_id=e.organization_id AND m.slug=e.model
  WHERE e.organization_id=${organizationId}::uuid AND NOT e.archived AND e.id<>${id}::uuid AND e.published_version IS NOT NULL
  UNION ALL
  SELECT t.data AS document,m.fields FROM cms_templates t JOIN cms_models m ON m.organization_id=t.organization_id AND m.slug=t.model
  WHERE t.organization_id=${organizationId}::uuid AND NOT ${publishedOnly}
 )
 SELECT 1 FROM documents d WHERE EXISTS(
  SELECT 1 FROM jsonb_each(d.fields) f
  WHERE (f.value->>'type'='relation' AND f.value->>'targetModel'=${model} AND lower(d.document->>f.key)=lower(${id}))
     OR (f.value->>'type'='component' AND EXISTS(
       SELECT 1 FROM jsonb_each(CASE WHEN jsonb_typeof(f.value->'fields')='object' THEN f.value->'fields' ELSE '{}'::jsonb END) nested
       WHERE nested.value->>'type'='relation' AND nested.value->>'targetModel'=${model} AND lower((d.document->f.key)->>nested.key)=lower(${id})
     ))
 ) LIMIT 1`);
 return rows.rows.length>0;
}
