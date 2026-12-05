import type { ActorContext, JsonRecord, Store } from './core.js';

export interface StorageAdapter {
  put(
    tenantId: string,
    key: string,
    data: Uint8Array,
    metadata?: Record<string, string>,
  ): Promise<{ key: string; version: string; size: number }>;
  get(
    tenantId: string,
    key: string,
    version?: string,
  ): Promise<{ data: Uint8Array; metadata: Record<string, string>; version: string } | undefined>;
  list(
    tenantId: string,
    prefix?: string,
  ): Promise<{ key: string; version: string; size: number }[]>;
  /** A bounded page ordered by UTF-8 object key, with an exclusive last-key cursor. */
  page?(
    tenantId: string,
    prefix: string,
    limit: number,
    after?: string,
  ): Promise<{ items: { key: string; version: string; size: number }[]; next?: string }>;
  delete(tenantId: string, key: string): Promise<void>;
}
export interface NotificationAdapter {
  send(message: {
    tenantId: string;
    channel: 'email' | 'sms' | 'push' | 'inapp';
    to: string;
    template?: string;
    subject?: string;
    body: string;
    metadata?: JsonRecord;
  }): Promise<{ id: string; status: 'queued' | 'sent' }>;
}
export interface PaymentOrderInput {
  tenantId: string;
  amountMinor: number;
  currency: string;
  reference: string;
  idempotencyKey?: string;
}
export interface PaymentRefundInput {
  tenantId: string;
  paymentId: string;
  orderId?: string;
  amountMinor?: number;
  idempotencyKey?: string;
}
export interface PaymentResult {
  id: string;
  status: string;
  provider?: string;
  checkoutSessionId?: string;
  clientSecret?: string;
}
export interface PaymentAdapter {
  readonly name?: string;
  createOrder(input: PaymentOrderInput): Promise<PaymentResult>;
  refund(input: PaymentRefundInput): Promise<PaymentResult>;
  recoverOrder?(input: PaymentOrderInput): Promise<PaymentResult>;
  recoverRefund?(input: PaymentRefundInput): Promise<PaymentResult>;
  reconcilePayment?(
    store: Store,
    ctx: ActorContext,
    orderId: string,
    paymentId: string,
  ): Promise<{ processed: boolean; duplicate?: boolean; paymentId: string }>;
}

export interface AuthenticationAdapter {
  verifyAccessToken(
    token: string,
  ): Promise<
    { tenantId: string; userId: string; roles: string[]; permissions: string[] } | undefined
  >;
}
export interface TelemetryAdapter {
  log(event: {
    level: 'debug' | 'info' | 'warn' | 'error';
    event: string;
    at: string;
    fields?: JsonRecord;
  }): void | Promise<void>;
}
export interface FeatureAdapter {
  execute(request: {
    ctx: ActorContext;
    featureId: string;
    action: string;
    input: JsonRecord;
    options: JsonRecord;
  }): Promise<unknown>;
}
export interface SaplingProviders {
  store?: Store;
  storage?: StorageAdapter;
  notifications?: NotificationAdapter;
  payments?: PaymentAdapter;
  authentication?: AuthenticationAdapter;
  telemetry?: TelemetryAdapter;
  capabilities?: Record<string, FeatureAdapter>;
}

export interface StructuralFeatureSchema {
  safeParseAsync(
    input: unknown,
  ): Promise<{ success: true; data: unknown } | { success: false; error: unknown }>;
}
/** Opt-in application-owned DTO/policy hooks, never replaces feature permission checks. */
export interface FeatureActionSettings {
  inputSchema?: StructuralFeatureSchema;
  outputSchema?: StructuralFeatureSchema;
  authorize?: (ctx: ActorContext, input: Readonly<JsonRecord>) => boolean | Promise<boolean>;
}
export interface FeatureSettings {
  enabled?: boolean;
  provider?: string;
  options?: JsonRecord;
  actions?: Record<string, FeatureActionSettings>;
}
