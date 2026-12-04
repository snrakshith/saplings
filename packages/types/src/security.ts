export type ThreatMode = 'monitor' | 'block';
export type ThreatSignal = { id: string; weight: number; evidence: string };
export interface RequestInfo {
  method?: string;
  url?: string;
  path?: string;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
  correlationId?: string;
  ip?: string;
  tenantId?: string;
  userId?: string;
}
export interface ThreatEvent {
  id: string;
  at: string;
  correlationId: string;
  fingerprint: string;
  riskScore: number;
  action: 'allow' | 'monitor' | 'block';
  signals: ThreatSignal[];
  method: string;
  path: string;
  tenantId?: string;
  requestKey: string;
}
export interface Rule {
  id: string;
  evaluate(request: RequestInfo): ThreatSignal | undefined;
}
export interface DefenderConfig {
  enabled?: boolean;
  mode?: ThreatMode;
  blockThreshold?: number;
  alertThreshold?: number;
  excludedPaths?: string[];
  protectedPaths?: string[];
  rateLimit?: { enabled?: boolean; maxRequests?: number; windowMs?: number };
  customRules?: Rule[];
  onThreat?: (event: ThreatEvent) => void | Promise<void>;
  onAlert?: (event: ThreatEvent) => void | Promise<void>;
  alertCooldownMs?: number;
  maxIdentities?: number;
  policy?: RuntimePolicy;
  promptPaths?: string[];
}
export interface HttpRequest {
  method?: string;
  url?: string;
  path?: string;
  headers: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
  body?: unknown;
  sapling?: {
    impersonatorId?: string;
    tenantId?: string;
    userId?: string;
    correlationId?: string;
    roles?: string[];
    permissions?: string[];
  };
}
export interface HttpResponse {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
  headersSent?: boolean;
}
export type HttpNext = (err?: unknown) => void;

export interface RateState {
  increment(key: string, windowMs: number): Promise<{ count: number; resetAt: number }>;
  claimAlert?(key: string, ttlMs: number): Promise<boolean>;
}
export interface RuntimePolicy {
  allowedOrigins?: string[];
  allowCredentials?: boolean;
  csrf?: {
    enabled: boolean;
    cookieName?: string;
    headerName?: string;
    trustedOrigins?: string[];
    verifyToken?: (req: HttpRequest, token: string) => boolean;
  };
  denyIPs?: string[];
  allowIPs?: string[];
  maxContentLength?: number;
  requireTLS?: boolean;
  trustedTLS?: (req: HttpRequest) => boolean;
  headers?: Record<string, string>;
  resolveIP?: (req: HttpRequest) => string | undefined;
  rateState?: RateState;
  failureMode?: 'block' | 'monitor';
  onError?: (error: unknown) => void;
}
