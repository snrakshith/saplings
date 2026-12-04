export type AsyncState<T> =
  | { status: 'idle' | 'pending' | 'cancelled'; data?: T; error?: never }
  | { status: 'success'; data: T; error?: never }
  | { status: 'error'; data?: T; error: unknown };

export interface FetchOptions<T> {
  request?: RequestInit;
  parse: (response: Response) => Promise<T>;
}

export interface StorageCodec<T> {
  encode(value: T): string;
  decode(value: string): T;
}
