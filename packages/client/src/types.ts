export interface Endpoint<Input, Output> {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string | ((input: Input) => string);
  body?: (input: Input) => unknown;
  parse: (value: unknown) => Output;
}

export interface ClientOptions {
  baseUrl: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  headers?: HeadersInit;
  /** Resolve short-lived credentials or CSRF headers per request; never log secrets. */
  getHeaders?: (signal: AbortSignal) => HeadersInit | Promise<HeadersInit>;
  credentials?: RequestCredentials;
}
