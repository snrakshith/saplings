import { useEffect, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { OnboardingEvidence } from '@saplings/types/console';
import { domains, type DomainId, type TenantSetup } from '../../onboarding.js';
import type { Environment } from '../../environments.js';
import { message, type consoleApi } from '../api.js';

export function RuntimeDomainVerification({ api, path, environment, drafts }: {
  api: ReturnType<typeof consoleApi>; path: string; environment: Environment; drafts: TenantSetup;
}) {
  const [domain, setDomain] = useState<DomainId>('flags');
  const [token, setToken] = useState('');
  const [evidence, setEvidence] = useState<OnboardingEvidence | null>(null);
  const [operationKey, setOperationKey] = useState(() => crypto.randomUUID());
  const [prior, setPrior] = useState('');
  const [expected, setExpected] = useState<string | null | undefined>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<'apply' | 'rollback' | 'provision'>();
  const [recoveryKey, setRecoveryKey] = useState('');
  const draft = drafts[domain];
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!evidence) return;
    setNow(Date.now());
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, evidence.observedAt + 60000 - Date.now()));
    return () => window.clearTimeout(timer);
  }, [evidence]);
  const fresh = Boolean(evidence && evidence.revision === draft?.revision && now >= evidence.observedAt && now - evidence.observedAt < 60000);
  async function run(action: 'verify' | 'evidence' | 'apply' | 'rollback' | 'provision' | 'recover') {
    if (!draft || busy || !token.trim()) return;
    setBusy(true);
    setError('');
    setNotice('');
    const credential = token;
    setToken('');
    if (action === 'apply' || action === 'rollback' || action === 'provision') setPending(action);
    else setEvidence(null);
    try {
      const response = await api<{ evidence: OnboardingEvidence | null; change?: { operationKey: string; version?: string | null; replayed: boolean }; recovery?: { state: string; change: unknown } }>(
        path + '/services/operations/onboarding', 'POST',
        { domain, revision: draft.revision, action,
          ...(action === 'recover' && { operationKey: recoveryKey }),
          ...((action === 'apply' || action === 'rollback' || action === 'provision') && { operationKey, expected,
            ...(action === 'rollback' && { priorOperationKey: prior }) }) },
        credential, environment,
      );
      setNow(Date.now());
      setEvidence(response.evidence);
      if (response.evidence) setExpected(response.evidence.flagVersion);
      if (response.recovery) {
        if (response.recovery.state === 'recorded' && recoveryKey === operationKey) {
          setPending(undefined);
          setOperationKey(crypto.randomUUID());
        }
        setNotice(response.recovery.state === 'recorded' ? 'Committed receipt found: ' + recoveryKey : 'No committed receipt found; outcome remains unknown.');
      } else if (response.change) {
        if (action === 'apply') setPrior(response.change.operationKey);
        else setPrior('');
        setExpected(response.change.version);
        setOperationKey(crypto.randomUUID());
        setPending(undefined);
        setNotice('Change recorded: ' + response.change.operationKey + '. Verify again before relying on runtime status.');
      } else if (!response.evidence) setNotice('No current revision-bound evidence.');
    } catch (cause) {
      setError(message(cause));
      if (action === 'apply' || action === 'rollback' || action === 'provision')
        setNotice('Outcome may be uncertain. Retry the same operation key; do not create another change.');
    } finally { setBusy(false); }
  }
  return (
    <section aria-label="SDK domain verification">
      <h3>SDK runtime verification and changes</h3>
      <p>Evidence is stored at the target, bound to the saved draft and operator. No credential is saved.</p>
      <label className="field">SDK area
        <select value={domain} disabled={busy || Boolean(pending)} onChange={(event) => {
          setDomain(event.target.value as DomainId); setEvidence(null); setExpected(undefined); setPrior(''); setNotice('');
        }}>
          {Object.entries(domains).map(([id, value]) => <option key={id} value={id}>{value.title}</option>)}
        </select>
      </label>
      <label className="field">Application operator token
        <input type="password" autoComplete="off" value={token} onChange={(event) => setToken(event.target.value)} />
      </label>
      <Button type="button" disabled={busy || !draft || !token.trim() || Boolean(pending)} onClick={() => void run('verify')}>Verify saved draft on SDK</Button>
      <Button type="button" disabled={busy || !draft || !token.trim() || Boolean(pending)} onClick={() => void run('evidence')}>Load recent evidence</Button>
      {evidence && <p>{fresh ? evidence.stage : 'Stale evidence'} · {evidence.detail} · {evidence.drift === null ? 'Drift unknown' : evidence.drift ? 'Drift detected' : 'Compared fields match'} · {new Date(evidence.observedAt).toISOString()}</p>}
      {domain === 'flags' && environment !== 'production' && (
        <>
          <p>Flag apply preserves variants; rollback restores the previous version only if the applied version remains current.</p>
          <Button type="button" disabled={busy || !draft || !token.trim() || expected === undefined || (!pending && !fresh) || pending === 'rollback'} onClick={() => {
            if (pending || window.confirm('Apply the saved SDK flag in ' + environment + '?')) void run('apply');
          }}>{pending === 'apply' ? 'Retry same apply' : 'Apply saved flag'}</Button>
          {!pending && <label className="field">Prior apply operation key (for rollback after reopening)<input value={prior} onChange={(event) => setPrior(event.target.value)} maxLength={36} /></label>}
          {prior && <Button type="button" disabled={busy || !draft || !token.trim() || expected === undefined || pending === 'apply'} onClick={() => {
            if (pending || window.confirm('Roll back the previous SDK flag change?')) void run('rollback');
          }}>{pending === 'rollback' ? 'Retry same rollback' : 'Roll back last apply'}</Button>}
          {pending && <p>Operation key: {operationKey}. Keep this screen open for a same-key retry.</p>}
        </>
      )}
      {['workspace', 'billing'].includes(domain) && environment !== 'production' && (
        <Button type="button" disabled={busy || !draft || !token.trim() || (Boolean(pending) && pending !== 'provision')} onClick={() => {
          if (pending || window.confirm('Provision missing resources only; existing differing resources are not overwritten. Continue?')) void run('provision');
        }}>{pending === 'provision' ? 'Retry same provisioning' : 'Provision saved configuration'}</Button>
      )}
      {['flags', 'workspace', 'billing'].includes(domain) && (
        <>
          <p>Copy the operation key before executing. To recover after reopening, enter the same key and authenticate as the original application operator.</p>
          <p>Current operation key: {operationKey}</p>
          <label className="field">Recovery operation key<input value={recoveryKey} onChange={(event) => setRecoveryKey(event.target.value)} maxLength={36} /></label>
          <Button type="button" disabled={busy || !draft || !token.trim() || !/^[a-f0-9-]{36}$/.test(recoveryKey)} onClick={() => void run('recover')}>Look up committed receipt</Button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
