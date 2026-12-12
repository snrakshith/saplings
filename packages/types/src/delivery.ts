/** Stable public entry point; domain contracts live in the owning delivery modules. */
export * from './delivery/scope.js';
export * from './delivery/flow.js';
export * from './delivery/altair.js';
import type {RuntimeOperation,RuntimeStatus,RuntimePlan} from './delivery/scope.js';
import type {FlowRequest} from './delivery/flow.js';
import type {AltairRequest} from './delivery/altair.js';
export type DomainRequest=FlowRequest|AltairRequest;

export type DeliveryCapability = { name: string; status: 'integration-pending' | 'planned' };
export type DeliveryPlatform = {
  projectId: string;
  tenantId: string;
  environment: string;
  flow: DeliveryCapability[];
  altair: DeliveryCapability[];
};

export type RuntimeInventory = {operations:RuntimeOperation[];summary:Record<RuntimeStatus,number>;offerings:unknown[]};
export type RuntimePreview = {plan:RuntimePlan;rendered:unknown;applied:false};

