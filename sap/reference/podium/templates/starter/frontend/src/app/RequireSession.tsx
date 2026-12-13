import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useSession } from '../core/session.js';

/** Navigation aid only. The API must enforce authorization on every request. */
export function RequireSession({
  children,
  message = 'Sign in to continue',
}: {
  children: ReactNode;
  message?: string;
}) {
  const { session, loading, error } = useSession();
  if (loading) return <p role="status">Loading workspace…</p>;
  if (error) return <p role="alert">{error}</p>;
  if (!session?.signedIn)
    return (
      <p>
        <Link to="/login">{message}</Link>
      </p>
    );
  return children;
}
