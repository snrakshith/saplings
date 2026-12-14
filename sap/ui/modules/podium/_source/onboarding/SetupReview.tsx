import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message, type consoleApi } from '../api.js';

type Review = {
  digest: string;
  complete: boolean;
  review: { status: string } | null;
  canRequest: boolean;
  canDecide: boolean;
};
export function SetupReview({ api, path }: { api: ReturnType<typeof consoleApi>; path: string }) {
  const [state, setState] = useState<Review>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(action?: 'request' | 'approve' | 'reject') {
    setBusy(true);
    setError('');
    try {
      if (action && state) await api(path, 'POST', { action, digest: state.digest });
      setState(await api<Review>(path));
    } catch (cause) {
      setState(undefined);
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="SDK setup approval">
      <h3>Independent SDK setup approval</h3>
      <Button type="button" disabled={busy} onClick={() => void run()}>
        Load current review
      </Button>
      {state && (
        <p>
          {state.complete
            ? (state.review?.status ?? 'Awaiting review request')
            : 'Complete all drafts and native platform approval first.'}
        </p>
      )}
      {state?.canRequest && (
        <Button type="button" disabled={busy} onClick={() => void run('request')}>
          Request SDK setup review
        </Button>
      )}
      {state?.canDecide && (
        <>
          <Button type="button" disabled={busy} onClick={() => void run('approve')}>
            Approve current setup
          </Button>
          <Button type="button" disabled={busy} onClick={() => void run('reject')}>
            Reject current setup
          </Button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
