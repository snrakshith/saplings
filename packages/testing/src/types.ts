export interface RecordedRequest {
  url: string;
  method: string;
  headers: Headers;
  body: string;
}

export type MockHandler = (request: RecordedRequest) => Response | Promise<Response>;

export interface MockRoute {
  method: string;
  path: string;
  handler: MockHandler;
}
export interface SessionFixture<S> {
  anonymous: S;
  authenticate(input: unknown): Promise<S | null> | S | null;
}
