export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };
export const environments = ['development', 'staging', 'production'] as const;
export type Environment = (typeof environments)[number];
export type BumpType = 'major' | 'minor' | 'patch';

export interface ConfigInput {
  projectId?:string;
  environment?: Environment;
  name: string;
  data: JsonObject;
  bumpType?: BumpType;
}
export interface ConfigVersion {
  projectId?:string;
  environment?: Environment;
  name: string;
  data: JsonObject;
  revision: number;
  version: string;
  createdAt: string;
}
export interface ConfigList {
  count: number;
  configs: ConfigVersion[];
}
export interface EventScope {
  projectId: string;
  environment: Environment;
}
export interface EventInput extends EventScope {
  eventId?: string;
  event: string;
  distinctId: string;
  properties?: JsonObject;
}
export interface ProductEvent extends EventScope {
  eventId: string;
  event: string;
  distinctId: string;
  properties: JsonObject;
  receivedAt: string;
}
export interface EventList { items: ProductEvent[] }
export interface EventReceipt { eventId: string; accepted: boolean }
export interface ApiErrorBody { error: string; requestId?: string }
