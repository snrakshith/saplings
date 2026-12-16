import type { Environment, ActorContext } from '@saplings/types/core';
import type { SaplingProviders, FeatureSettings } from '@saplings/types/providers';
export type {
  Environment,
  ActorContext,
  JsonRecord,
  ResourceRecord,
  ResourceCursor,
  Store,
} from '@saplings/types/core';
export type {
  StorageAdapter,
  NotificationAdapter,
  PaymentOrderInput,
  PaymentRefundInput,
  PaymentResult,
  PaymentAdapter,
  AuthenticationAdapter,
  TelemetryAdapter,
  FeatureAdapter,
  SaplingProviders,
  StructuralFeatureSchema,
  FeatureActionSettings,
  FeatureSettings,
} from '@saplings/types/providers';

import type { DefenderConfig, HttpRequest, ScannerAdapter, ScanOptions } from '@saplings/security';
export interface PaymentConfig {
  enabled?: boolean;
  provider?: 'cashfree' | 'razorpay' | 'stripe' | 'paypal' | 'custom';
  cashfree?: import('./payments/cashfree.js').CashfreeOptions;
  razorpay?: { keyId: string; secret: string; webhookSecret?: string };
  stripe?: { secret: string };
}
export type ServiceConfig = {
  supportSla?: import('./platform/support-operations.js').SupportPolicy;
  accountPasswordPolicy?: import('./kingsman/saas-accounts.js').AccountPasswordPolicy;
  providerWorkflows?: Record<
    string,
    import('./workflows/provider-workflow.js').ProviderWorkflowDefinition
  >;
  domainPolicies?: Record<string, import('./data/domain-policy.js').DomainPolicy>;
  retentionPolicies?: Record<string, { days: number; terminalStatuses?: readonly string[] }>;
  providerOperations?: Record<string, import('./platform/provider-operations.js').OperationDriver>;
  recurring?: import('./billing/recurring.js').RecurringSettings;
  planReferences?: import('./platform/management-inventory.js').PlanReferencePolicy;
  offboarding?: import('./tenancy/offboarding.js').OffboardingSettings;
  dataCollections?: string[];
  encryptionKey?: Uint8Array;
  impersonationScopes?: string[];
  challengeDelivery?: (message: {
    tenantId: string;
    email: string;
    secret: string;
    purpose: string;
  }) => Promise<void>;
  worker?: import('./workflows/worker.js').WorkerSettings;
  operations?: import('./platform/operations.js').OperationsSettings;
};
export interface PlatformConfig {
  /** Kong-inspired gateway configuration and infrastructure adapters. */
  harbor?: {
    config: import('./harbor/index.js').GatewayConfig;
    dependencies?: import('./harbor/index.js').GatewayDependencies;
  };
  /** Keycloak-inspired realm config. Production requires stable keys, a real store, Argon2id and transport integration. */
  kingsman?: {
    config: import('./kingsman/index.js').RealmConfig;
    dependencies?: import('./kingsman/index.js').IdentityDependencies;
  };
  /** @deprecated Use harbor; both names cannot be set. */
  gateway?: {
    config: import('./harbor/index.js').GatewayConfig;
    dependencies?: import('./harbor/index.js').GatewayDependencies;
  };
  /** @deprecated Use kingsman; both names cannot be set. */
  identity?: {
    config: import('./kingsman/index.js').RealmConfig;
    dependencies?: import('./kingsman/index.js').IdentityDependencies;
  };
}
export interface SaplingConfig {
  app: { id: string; environment: Environment; name?: string };
  platforms?: PlatformConfig;
  realtime?: import('./realtime/index.js').RealtimeConfig;
  middleware?: import('@saplings/middleware').MiddlewareConfig;
  quality?:
    | import('./quality/quality-config.js').BackendQualityConfig
    | import('@saplings/quality-contracts').QualityConfig;
  /** Service-specific configuration. */
  services?: ServiceConfig;
  /** @deprecated Use services instead. Cannot be combined with services. */
  expanded?: ServiceConfig;
  runtime?: { allowInMemoryInProduction?: boolean; maxUploadBytes?: number };
  /** Per-capability overrides keyed by catalog IDs (not automatic implementations). */
  features?: Record<string, FeatureSettings>;
  tenancy?: { enabled?: boolean; enforceContext?: boolean };
  auth?: { enabled?: boolean; apiKeys?: { enabled?: boolean; defaultTtlDays?: number } };
  access?: { enabled?: boolean; enforceOnServices?: boolean; defaultDecision?: 'allow' | 'deny' };
  security?: {
    scanner?: {
      enabled?: boolean;
      root?: string;
      allowedHosts?: string[];
      enabledScannerIds?: string[];
      adapters?: Record<string, ScannerAdapter>;
      reports?: ScanOptions['reports'];
      dns?: ScanOptions['dns'];
      threatIntelligence?: ScanOptions['threatIntelligence'];
    };
    defender?: DefenderConfig;
  };
  billing?: { enabled?: boolean; currency?: string };
  storage?: {
    enabled?: boolean;
    provider?: 'memory' | 'custom';
    maxUploadBytes?: number;
    /** Stable secret, shared by replicas; changing it invalidates existing cursors. */
    cursorKey?: Uint8Array;
    authorizeObject?: (
      ctx: ActorContext,
      action: 'read' | 'write' | 'delete' | 'list',
      key: string,
    ) => Promise<boolean> | boolean;
  };
  notifications?: { enabled?: boolean; provider?: string };
  payments?: PaymentConfig;
  audit?: { enabled?: boolean };
  analytics?: { enabled?: boolean };
  featureFlags?: { enabled?: boolean };
  workflows?: { enabled?: boolean; maxAttempts?: number };
  observability?: { enabled?: boolean };
  hooks?: {
    resolveRequestContext?: (
      req: HttpRequest,
    ) => ActorContext | undefined | Promise<ActorContext | undefined>;
    onError?: (error: Error) => void;
  };
  providers?: SaplingProviders;
}
export interface ResolvedConfig extends SaplingConfig {
  runtime: { allowInMemoryInProduction: boolean; maxUploadBytes: number };
  tenancy: { enabled: boolean; enforceContext: boolean };
  auth: { enabled: boolean; apiKeys: { enabled: boolean; defaultTtlDays: number } };
  access: { enabled: boolean; enforceOnServices: boolean; defaultDecision: 'allow' | 'deny' };
  security: {
    scanner: {
      enabled: boolean;
      root?: string;
      allowedHosts?: string[];
      enabledScannerIds?: string[];
      adapters?: Record<string, ScannerAdapter>;
      reports?: ScanOptions['reports'];
      dns?: ScanOptions['dns'];
      threatIntelligence?: ScanOptions['threatIntelligence'];
    };
    defender: DefenderConfig;
  };
  billing: { enabled: boolean; currency: string };
  storage: {
    enabled: boolean;
    provider: 'memory' | 'custom';
    maxUploadBytes: number;
    cursorKey?: Uint8Array;
    authorizeObject?: NonNullable<SaplingConfig['storage']>['authorizeObject'];
  };
  notifications: { enabled: boolean; provider: string };
  payments: PaymentConfig & { enabled: boolean; provider: NonNullable<PaymentConfig['provider']> };
  audit: { enabled: boolean };
  analytics: { enabled: boolean };
  featureFlags: { enabled: boolean };
  workflows: { enabled: boolean; maxAttempts: number };
  observability: { enabled: boolean };
}
export { SaasIdentityError as SaplingError } from './kingsman/index.js';
