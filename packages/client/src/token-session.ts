export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

export interface RefreshTokenVault {
  read(): Promise<string | null>;
  write(token: string): Promise<void>;
  clear(): Promise<void>;
}

/** Adapter owns native OIDC, PKCE and token verification. Only refresh tokens are persisted. */
export function createTokenSession(options: {
  vault: RefreshTokenVault;
  refresh: (token: string) => Promise<SessionTokens>;
  revoke?: (token: string) => Promise<void>;
  now?: () => number;
  skewMs?: number;
}) {
  const now = options.now ?? Date.now;
  const skewMs = options.skewMs ?? 30000;
  if (!Number.isSafeInteger(skewMs) || skewMs < 0) throw new Error('Invalid session skew');
  let current: SessionTokens | undefined;
  let generation = 0;
  let chain: Promise<unknown> = Promise.resolve();
  let refreshing: Promise<string> | undefined;
  function serialize<T>(work: () => Promise<T>) {
    const next = chain.then(work);
    chain = next.catch(() => undefined);
    return next;
  }
  function validate(tokens: SessionTokens) {
    if (
      !tokens.accessToken ||
      !tokens.refreshToken ||
      !Number.isFinite(tokens.expiresAt) ||
      tokens.expiresAt <= now() + skewMs
    )
      throw new Error('Invalid session tokens');
  }
  return {
    establish(tokens: SessionTokens) {
      const epoch = ++generation;
      current = undefined;
      refreshing = undefined;
      return serialize(async () => {
        if (epoch !== generation) throw new Error('Session changed');
        await options.vault.clear();
        validate(tokens);
        await options.vault.write(tokens.refreshToken);
        if (epoch !== generation) throw new Error('Session changed');
        current = { ...tokens };
      });
    },
    getAccessToken(): Promise<string> {
      if (current && current.expiresAt > now() + skewMs)
        return Promise.resolve(current.accessToken);
      if (refreshing) return refreshing;
      const epoch = generation;
      const task = serialize(async () => {
        if (epoch !== generation) throw new Error('Session changed');
        const token = current?.refreshToken ?? (await options.vault.read());
        if (!token || epoch !== generation) throw new Error('Sign in required');
        try {
          const next = await options.refresh(token);
          validate(next);
          if (epoch !== generation) {
            await options.revoke?.(next.refreshToken).catch(() => undefined);
            throw new Error('Session changed');
          }
          await options.vault.write(next.refreshToken);
          if (epoch !== generation) throw new Error('Session changed');
          current = { ...next };
          return next.accessToken;
        } catch (error) {
          if (epoch === generation) {
            current = undefined;
            await options.vault.clear();
          }
          throw error;
        }
      });
      refreshing = task;
      const reset = () => {
        if (refreshing === task) refreshing = undefined;
      };
      void task.then(reset, reset);
      return task;
    },
    signOut() {
      generation++;
      current = undefined;
      refreshing = undefined;
      return serialize(async () => {
        const token = await options.vault.read();
        await options.vault.clear();
        if (token) await options.revoke?.(token);
      });
    },
  };
}
