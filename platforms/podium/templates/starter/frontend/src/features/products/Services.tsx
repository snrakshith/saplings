import { useEffect, useMemo, useState } from 'react';
import { Button, Card } from '@saplings/murphi-ui';
import { createConfigReader } from '@saplings/uikit/remote-config/browser';
import { createMinerClient } from '@saplings/sdk/miner/browser';
import { post, request } from '../../lib/api.js';
import { useSession } from '../../core/session.js';
import { SessionFields } from '../auth/SessionFields.js';

const miner = createMinerClient();
export function Services() {
  const { session, error: sessionError, signIn, signOut, setConsent } = useSession();
  const [welcome, setWelcome] = useState('Welcome to Saplings Starter');
  const [workspace, setWorkspace] = useState('Your workspace is ready');
  const [experiment, setExperiment] = useState('onboarding');
  const [flag, setFlag] = useState('starter-banner');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const publicConfig = useMemo(
    () =>
      createConfigReader('/api/public/config/welcome', { message: 'Welcome to Saplings Starter' }),
    [],
  );
  const privateConfig = useMemo(
    () => createConfigReader('/api/config/workspace', { message: 'Your workspace is ready' }),
    [],
  );

  const signedIn = session?.signedIn ?? false;
  useEffect(() => {
    let active = true;
    if (!signedIn) privateConfig.reset();
    async function read() {
      const value = await publicConfig.read();
      if (active) setWelcome(value.message);
      if (signedIn) {
        const value = await privateConfig.read();
        if (active) setWorkspace(value.message);
      }
    }
    void read();
    const timer = setInterval(() => void read(), 30_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [signedIn, privateConfig, publicConfig]);

  async function run(task: () => Promise<string>) {
    setBusy(true);
    setNotice('');
    setError('');
    try {
      setNotice(await task());
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to complete the action.');
    } finally {
      setBusy(false);
    }
  }
  if (!session)
    return error || sessionError ? (
      <p role="alert">{error || sessionError}</p>
    ) : (
      <p role="status">Loading services…</p>
    );

  async function login(input: { login: string; password: string } | { token: string }) {
    privateConfig.reset();
    const next = await signIn(input);
    return next.consent ? 'Signed in and linked anonymous events.' : 'Signed in.';
  }
  return (
    <>
      <h1>Remote Config and Miner</h1>
      <p>Read published application settings and send explicit product events from the starter.</p>
      {error && <p role="alert">{error}</p>}
      <p role="status">{notice}</p>
      <Card className="capability-card">
        <h2>Published configuration</h2>
        <p>
          Public message: <strong>{welcome}</strong>
        </p>
        {session.signedIn && (
          <p>
            Workspace message: <strong>{workspace}</strong>
          </p>
        )}
        <Button
          variant="outlined"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              setWelcome((await publicConfig.read(Date.now(), { force: true })).message);
              if (session.signedIn)
                setWorkspace((await privateConfig.read(Date.now(), { force: true })).message);
              return 'Read published configuration.';
            })
          }
        >
          Refresh configuration
        </Button>
      </Card>
      <section>
        <h2>Session and analytics</h2>
        {session.signedIn ? (
          <Button
            variant="outlined"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await signOut();
                privateConfig.reset();
                return 'Signed out.';
              })
            }
          >
            Sign out
          </Button>
        ) : (
          <SessionFields
            durable={session.profile === 'durable'}
            disabled={busy}
            signIn={(input) => run(() => login(input))}
          />
        )}
        <div className="starter-actions">
          <Button
            disabled={busy}
            variant="outlined"
            onClick={() =>
              void run(async () => {
                const enabled = !session.consent;
                await setConsent(enabled);
                return enabled ? 'Analytics consent saved.' : 'Analytics consent withdrawn.';
              })
            }
          >
            {session.consent ? 'Withdraw analytics consent' : 'Allow analytics'}
          </Button>
          <Button
            disabled={busy || !session.consent}
            onClick={() =>
              void run(async () => {
                await miner.track('starter.viewed', { page: 'services' });
                return 'Browser event recorded.';
              })
            }
          >
            Record browser event
          </Button>
          <Button
            disabled={busy || !session.consent}
            onClick={() =>
              void run(async () => {
                await miner.productEvent('active', crypto.randomUUID(), new Date().toISOString());
                return 'Canonical product activity recorded.';
              })
            }
          >
            Record product activity
          </Button>
          <Button
            disabled={busy || !session.consent || !session.signedIn}
            onClick={() =>
              void run(async () => {
                await miner.productEvent('signup', crypto.randomUUID(), new Date().toISOString());
                return 'Example product signup recorded.';
              })
            }
          >
            Record example signup
          </Button>
          <Button
            disabled={busy || !session.consent || !session.signedIn}
            onClick={() =>
              void run(async () => {
                await miner.productEvent(
                  'activated',
                  crypto.randomUUID(),
                  new Date().toISOString(),
                );
                return 'Example product activation recorded.';
              })
            }
          >
            Record example activation
          </Button>
          <p>
            Example lifecycle events are explicit demonstrations, not automatic account registration
            or onboarding completion. Only send them after the corresponding action in a real
            application.
          </p>
          <Button
            disabled={busy || !session.signedIn || !session.consent}
            onClick={() =>
              void run(async () => {
                await post('/api/miner/server-event', {});
                return 'Server event recorded.';
              })
            }
          >
            Record server event
          </Button>
        </div>
      </section>
      <section>
        <h2>Flags and experiments</h2>
        <label className="catalog-search">
          Flag ID
          <input value={flag} onChange={(event) => setFlag(event.target.value)} />
        </label>
        <Button
          disabled={busy || !session.consent || !flag}
          onClick={() =>
            void run(async () => {
              const result = await miner.flag(flag);
              return result.enabled ? 'Flag enabled.' : 'Flag disabled.';
            })
          }
        >
          Evaluate flag
        </Button>
        <label className="catalog-search">
          Experiment ID
          <input value={experiment} onChange={(event) => setExperiment(event.target.value)} />
        </label>
        <Button
          disabled={busy || !session.consent || !experiment}
          onClick={() =>
            void run(async () => {
              const result = await miner.assign(experiment);
              if (!result) return 'No active assignment for this visitor.';
              await miner.expose(experiment, result.variant);
              await miner.track('starter.completed');
              return 'Exposure and conversion recorded for ' + result.variant + '.';
            })
          }
        >
          Run experiment journey
        </Button>
      </section>
    </>
  );
}
