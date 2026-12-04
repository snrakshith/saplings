export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
export interface LogEvent {
  level: LogLevel;
  event: string;
  at?: string;
  fields?: Record<string, unknown>;
}
export interface LoggerOptions {
  serviceName: string;
  minLevel?: LogLevel;
  redactKeys?: readonly string[];
  write?: (line: string) => void | Promise<void>;
}
