import { useState, useEffect } from 'react';
import { Button } from '@saplings/murphi-ui';
import { post } from '../../lib/api.js';
import { useSession } from '../../core/session.js';
import { SessionFields } from './SessionFields.js';

export function Identity() {
  const { session, error: loadingError, signIn, signOut } = useSession();
  const [operator, setOperator] = useState<{ token: string; expiresIn: number }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!operator) return;
    const timer = setTimeout(() => setOperator(undefined), operator.expiresIn * 1000);
    return () => clearTimeout(timer);
  }, [operator]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'The session action failed.');
    } finally {
      setBusy(false);
    }
  }

  if (loadingError) return <p role="alert">{loadingError}</p>;
  if (!session) return <p role="status">Loading identity…</p>;
  return (
    <>
      <h1>{session.profile === 'durable' ? 'Kingsman sign-in' : 'Identity setup'}</h1>
      {session.profile === 'local' && (
        <p>
          Use a token from the API terminal to sign in.{' '}
          <a href="/dashboard#kingsman">Open the Kingsman check</a>.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {!session.signedIn ? (
        <SessionFields
          durable={session.profile === 'durable'}
          disabled={busy}
          signIn={(input) =>
            run(async () => {
              await signIn(input);
            })
          }
        />
      ) : (
        <>
          <p role="status">Signed in.</p>
          <Button
            variant="outlined"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await signOut();
                setOperator(undefined);
              })
            }
          >
            Sign out
          </Button>
          {session.canOperate && (
            <section className="capability-card">
              <h2>Connect Developer Console</h2>
              <Button
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const credentials = await post<{ token: string; expiresIn: number }>(
                      '/api/starter/operator-token',
                      {},
                    );
                    setOperator(credentials);
                  })
                }
              >
                Create operator token
              </Button>
              {operator && (
                <label className="catalog-search">
                  Console operator token
                  <textarea readOnly value={operator.token} rows={4} />
                </label>
              )}
            </section>
          )}
        </>
      )}
    </>
  );
}
