export type DeliveryCapability = { name: string; status: 'integration-pending' | 'planned' };
export type DeliveryPlatform = {
  projectId: string;
  tenantId: string;
  environment: string;
  flow: DeliveryCapability[];
  altair: DeliveryCapability[];
};
