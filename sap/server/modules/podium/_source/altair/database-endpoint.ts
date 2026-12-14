import type { DatabaseRequest, RuntimeOperation, RuntimeScope } from '../../shared/runtime-operations.js';
import { provisionerBindings, provisionerNamespace, provisionerOperationIdentity, type ProvisionerBinding } from './provisioner-identity.js';
import { validSecretReference } from '../delivery/secret-bindings.js';

type Engine = DatabaseRequest['engine'];
export type DatabaseEndpointProfile = {
 engine: Engine; service: string; serviceUid: string; port: number; caReference: string;
};
export type DatabaseServiceObservation = {
 namespace: string; name: string; uid: string; operationIdentity: string;
 type: string; ports: readonly number[]; externalName?: string; externalIPs?: readonly string[];
};
export type ScopedDatabaseEndpoint = Readonly<{
 engine: Engine; hostname: string; port: number; caReference: string;
 tls: Readonly<{ required: true; rejectUnauthorized: true; serverName: string }>;
}>;
type Target = Readonly<{ binding: ProvisionerBinding; namespace: string; identity: string; operationId: string }>;
export interface DatabaseEndpointPort {
 authorize(scope: RuntimeScope, operation: RuntimeOperation): Promise<boolean>;
 verifyNamespace(target: Target, signal: AbortSignal): Promise<boolean>;
 /** Host-owned profile from the reviewed operator configuration, never request parameters. */
 profile(target: Target, signal: AbortSignal): Promise<DatabaseEndpointProfile | null>;
 /** Read the exact live service and independently verify ownership against the operation. */
 observeService(target: Target, service: string, signal: AbortSignal): Promise<DatabaseServiceObservation | null>;
 /** Host must use the exact scoped CA and credentials; prove TLS hostname, authentication and engine readiness.
  * No insecure TLS, redirects to arbitrary hosts, or boolean supplied by the request.
  */
 verifyNative(target: Target, endpoint: ScopedDatabaseEndpoint, signal: AbortSignal): Promise<boolean>;
}
const serviceName = /^[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const engines = new Set<unknown>(['postgres','mongodb','valkey','kafka']);

/** Opt-in internal endpoint and connectivity gate. Does not configure a CNI, create services,
 * resolve credential bytes or implement native clients. Only host-approved cluster-local DNS
 * names are returned after service identity and native TLS verification.
 */
export function createDatabaseEndpointResolver(bindings: readonly ProvisionerBinding[], port: DatabaseEndpointPort) {
 const registry = provisionerBindings(bindings);
 return async (scope: RuntimeScope, operation: RuntimeOperation, signal: AbortSignal): Promise<ScopedDatabaseEndpoint | null> => {
  try {
   if (signal.aborted || operation.plan.kind !== 'database' ||
       !['running','succeeded','unknown'].includes(operation.status) || !engines.has(operation.plan.spec.engine)) return null;
   const binding = registry.get(scope);
   if (!binding) return null;
   const target: Target = {binding, namespace: provisionerNamespace(scope), identity: provisionerOperationIdentity(scope, operation.id), operationId: operation.id};
   const allowed = async () => !signal.aborted && await port.authorize(scope, operation) &&
     !signal.aborted && await port.verifyNamespace(target, signal) && !signal.aborted;
   if (!await allowed()) return null;
   const profile = await port.profile(target, signal);
   if (!profile || profile.engine !== operation.plan.spec.engine || !serviceName.test(profile.service) ||
       !uuid.test(profile.serviceUid) || !Number.isInteger(profile.port) || profile.port < 1 || profile.port > 65535 ||
       !validSecretReference(profile.caReference) || signal.aborted) return null;
   const expected = {...profile};
   const matches = (service: DatabaseServiceObservation | null) => !!service &&
     service.namespace === target.namespace && service.name === expected.service &&
     service.uid === expected.serviceUid && service.operationIdentity === target.identity &&
     service.type === 'ClusterIP' && !service.externalName &&
     (!service.externalIPs || service.externalIPs.length === 0) &&
     Array.isArray(service.ports) && service.ports.includes(expected.port);
   if (!matches(await port.observeService(target, expected.service, signal)) || !await allowed()) return null;
   const hostname = expected.service + '.' + target.namespace + '.svc.cluster.local';
   const endpoint: ScopedDatabaseEndpoint = Object.freeze({
    engine: expected.engine, hostname, port: expected.port, caReference: expected.caReference,
    tls: Object.freeze({required: true, rejectUnauthorized: true, serverName: hostname})
   });
   if (!await port.verifyNative(target, endpoint, signal) || !await allowed()) return null;
   // Detect replacement or changes while the native probe was in flight.
   if (!matches(await port.observeService(target, expected.service, signal)) || !await allowed()) return null;
   return endpoint;
  } catch {
   return null;
  }
 };
}
