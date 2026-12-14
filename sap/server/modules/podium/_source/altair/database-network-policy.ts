import type { RuntimeScope, RuntimeOperation } from '../../shared/runtime-operations.js';
import { provisionerNamespace, provisionerOperationIdentity } from './provisioner-identity.js';

export type DatabasePeer = { namespace: string; podLabels: Readonly<Record<string,string>> };
type PolicyInput = {scope:RuntimeScope;operation:RuntimeOperation;databaseLabels:Readonly<Record<string,string>>;
 ports:readonly number[];ingress:readonly DatabasePeer[];egress:readonly (DatabasePeer & {ports:readonly number[]})[]};
const labelName=/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const labelKey=/^(?:[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?\/)?[a-zA-Z0-9](?:[a-zA-Z0-9_.-]{0,61}[a-zA-Z0-9])?$/;
const labelValue=/^[a-zA-Z0-9](?:[a-zA-Z0-9_.-]{0,61}[a-zA-Z0-9])?$/;
function labels(input:Readonly<Record<string,string>>) {
 const entries=Object.entries(input);
 if (!entries.length||entries.length>20||entries.some(([k,v])=>!labelKey.test(k)||typeof v!=='string'||!labelValue.test(v))) throw Error('Invalid network selector.');
 return Object.fromEntries(entries);
}
function ports(input:readonly number[]) {
 if (!Array.isArray(input)||!input.length||input.length>16||input.some(p=>!Number.isSafeInteger(p)||p<1||p>65535)) throw Error('Invalid network ports.');
 return [...new Set(input)].sort((a,b)=>a-b).map(port=>({protocol:'TCP',port}));
}
function peer(p:DatabasePeer) {
 if (!labelName.test(p.namespace)) throw Error('Invalid peer namespace.');
 return {namespaceSelector:{matchLabels:{'kubernetes.io/metadata.name':p.namespace}},podSelector:{matchLabels:labels(p.podLabels)}};
}
/** Render a resource-specific ingress/egress isolation policy from host-owned selectors.
 * Kubernetes policies are additive: the host must independently exclude conflicting allow
 * policies and verify CNI support, peer identity, DNS/operator/replication dependencies.
 * Never use untrusted request data as selectors. No apply or live isolation claim.
 */
export function renderDatabaseNetworkPolicy(input:PolicyInput) {
 const {scope,operation}=input;
 if(operation.plan.kind!=='database'||!['postgres','mongodb','valkey','kafka'].includes(String(operation.plan.spec.engine))||
    input.ingress.length>32||input.egress.length>32) throw Error('Invalid database network profile.');
 const namespace=provisionerNamespace(scope), identity=provisionerOperationIdentity(scope,operation.id);
 const selected=labels(input.databaseLabels);
 // The controller/host must arrange this immutable operation label on the actual database pods.
 if(selected['saplings.io/operation']!==identity) throw Error('Database pod ownership selector required.');
 return {apiVersion:'networking.k8s.io/v1',kind:'NetworkPolicy',metadata:{namespace,name:'pd-db-'+identity,
  labels:{'app.kubernetes.io/managed-by':'podium','saplings.io/operation':identity}},
  spec:{podSelector:{matchLabels:selected},policyTypes:['Ingress','Egress'],
   ingress:input.ingress.length?[{from:input.ingress.map(peer),ports:ports(input.ports)}]:[],
   egress:input.egress.map(p=>({to:[peer(p)],ports:ports(p.ports)}))}};
}
