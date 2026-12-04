import type { Result, Option } from '@saplings/types/utility';
export type * from '@saplings/types/utility';

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });
export const some = <T>(value: T): Option<T> => ({ some: true, value });
export const none = (): Option<never> => ({ some: false });
export const isOk = <T, E>(result: Result<T, E>): result is { ok: true; value: T } => result.ok;
export const isErr = <T, E>(result: Result<T, E>): result is { ok: false; error: E } => !result.ok;
export const isSome = <T>(option: Option<T>): option is { some: true; value: T } => option.some;
