export const config = {
 apiBase: import.meta.env.VITE_API_BASE || '/api/v1',
 sentryDsn: import.meta.env.VITE_SENTRY_DSN || '',
 release: import.meta.env.VITE_RELEASE || 'development',
} as const;
