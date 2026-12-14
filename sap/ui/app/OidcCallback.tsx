import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSession } from './session.tsx';
import { Notice } from '../components/primitives.tsx';

export default function OidcCallback() {
  const { completeOidc } = useSession();
  const navigate = useNavigate();
  const started = useRef(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const params = new URLSearchParams(location.search);
    const code = params.get('code'), state = params.get('state');
    const proof = sessionStorage.getItem('sap-oidc-proof');
    sessionStorage.removeItem('sap-oidc-proof');
    history.replaceState(history.state, '', '/oidc/callback');
    if (!code || !state || !proof || params.has('error')) { setError('SSO sign-in could not be completed.'); return; }
    void completeOidc(code, state, proof).then(() => navigate('/', { replace: true })).catch(() => setError('SSO sign-in failed. Start again.'));
  }, [completeOidc, navigate]);
  return error ? <><Notice error>{error}</Notice><Link to="/">Back to sign in</Link></> : <Notice>Completing SSO sign-in…</Notice>;
}
