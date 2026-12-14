import type { RuntimeOperation, RuntimeScope } from '../../../../shared/podium/delivery/index.ts';

export type StorePlatform = 'android' | 'ios';
/** Trusted durable dispatch record, produced only after binding the uploaded artifact to the store release. */
export type StoreDispatchReceipt = {
 scope: RuntimeScope; operationId: string; platform: StorePlatform; applicationId: string;
 commit: string; artifactSha256: string; version: string; releaseId: string;
};
/** Fresh provider read, not an echo of the dispatch request. Adapter owns authentication and normalization. */
export type StoreReleaseObservation = {
 platform: StorePlatform; applicationId: string; version: string; releaseId: string;
 state: 'processing' | 'review' | 'published' | 'rejected' | 'unknown';
};
export interface MobileStoreReconciliationPort {
 authorize(scope: RuntimeScope, operation: RuntimeOperation): Promise<boolean>;
 readReceipt(scope: RuntimeScope, operationId: string): Promise<StoreDispatchReceipt | null>;
 /** Must use the scoped store account and an independent, read-only provider request. */
 observe(scope: RuntimeScope, receipt: Readonly<StoreDispatchReceipt>, signal: AbortSignal): Promise<StoreReleaseObservation | null>;
}
const nonempty = (value: unknown): value is string =>
 typeof value === 'string' && value.length > 0 && value.length <= 256 && value.trim() === value;
const sameScope = (a: RuntimeScope, b: RuntimeScope) =>
 a.projectId === b.projectId && a.tenantId === b.tenantId && a.environment === b.environment;

/** Conservative observation for NativeMobileHost.observe. Never dispatches or retries uploads.
 * This proves matching published store state only, not installation on a real device.
 * Concrete adapters and the durable receipt repository are separate integration gates.
 */
export function createStoreReconciler(port: MobileStoreReconciliationPort) {
 return async ({scope, operation, signal}: {scope: RuntimeScope; operation: RuntimeOperation; signal: AbortSignal}): Promise<'verified' | 'unknown'> => {
  const spec = operation.plan.spec;
  const platform = spec.platform;
  const applicationId = platform === 'android' ? spec.androidApplicationId : spec.iosBundleId;
  if (signal.aborted || operation.plan.kind !== 'mobile' || spec.releaseKind !== 'native' ||
      (platform !== 'android' && platform !== 'ios') ||
      !operation.approvedBy || operation.approvedBy === operation.requestedBy ||
      !['running', 'unknown', 'succeeded'].includes(operation.status) ||
      !nonempty(applicationId) || typeof spec.commit !== 'string' || !/^[a-f0-9]{40}$/.test(spec.commit)) return 'unknown';
  try {
   if (!await port.authorize(scope, operation) || signal.aborted) return 'unknown';
   const record = await port.readReceipt(scope, operation.id);
   if (!record || signal.aborted || !sameScope(record.scope, scope) || record.operationId !== operation.id ||
       record.platform !== platform || record.applicationId !== applicationId || record.commit !== spec.commit ||
       !/^[a-f0-9]{64}$/.test(record.artifactSha256) || !nonempty(record.version) || !nonempty(record.releaseId)) return 'unknown';
   // Snapshot the evidence before crossing the provider boundary.
   const receipt = Object.freeze({...record, scope: Object.freeze({...record.scope})});
   if (!await port.authorize(scope, operation) || signal.aborted) return 'unknown';
   const observed = await port.observe(scope, receipt, signal);
   if (!observed || signal.aborted || observed.state !== 'published' ||
       observed.platform !== platform || observed.applicationId !== applicationId ||
       observed.version !== receipt.version || observed.releaseId !== receipt.releaseId) return 'unknown';
   return await port.authorize(scope, operation) && !signal.aborted ? 'verified' : 'unknown';
  } catch {
   return 'unknown';
  }
 };
}
