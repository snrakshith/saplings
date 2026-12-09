import { Button } from '@saplings/murphi-ui';
import type { ConsoleSession } from '../../../contracts.js';
import type { PersonalSettingsView } from '../../../personal-settings.js';
import { PersonalSettingsForm } from './PersonalSettingsForm.js';
import { MySessions } from './MySessions.js';

export function MySettings({
  operator,
  browserSession,
  lock,
  openAccess,
  personal,
  personalError,
  onPersonalSaved,
}: {
  operator: ConsoleSession;
  browserSession: boolean;
  lock: () => void;
  openAccess: () => void;
  personal?: PersonalSettingsView;
  personalError: string;
  onPersonalSaved: (view: PersonalSettingsView) => void;
}) {
  return (
    <>
      <header className="page-heading">
        <h1>My settings</h1>
      </header>
      <section className="panel" aria-label="My profile">
        <h2>Profile</h2>
        {personal && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <span
              aria-hidden="true"
              style={{
                background: {
                  slate: '#475569',
                  blue: '#1d4ed8',
                  teal: '#0f766e',
                  purple: '#7e22ce',
                }[personal.settings.avatarColor],
                color: '#fff',
                borderRadius: '50%',
                width: '48px',
                height: '48px',
                display: 'grid',
                placeItems: 'center',
              }}
            >
              {(personal.settings.displayName || operator.id)
                .split(/\s+/)
                .slice(0, 2)
                .map((word) => [...word][0])
                .join('')
                .toUpperCase()}
            </span>
            <div>
              <strong>{personal.settings.displayName || operator.id}</strong>
              {personal.settings.jobTitle && <p>{personal.settings.jobTitle}</p>}
            </div>
          </div>
        )}
        <dl>
          <dt>Authenticated principal</dt>
          <dd>{operator.id}</dd>
          <dt>Console role</dt>
          <dd>{operator.role}</dd>
          <dt>Authentication</dt>
          <dd>{browserSession ? 'Browser identity session' : 'Scoped console credential'}</dd>
        </dl>
        <p>
          Identity and access are controlled by the configured authentication provider or console
          administrator. This page does not change authoritative identity claims.
        </p>
        <Button type="button" onClick={openAccess}>
          View my access policy
        </Button>
      </section>
      {browserSession && personal && (
        <PersonalSettingsForm view={personal} onSaved={onPersonalSaved} />
      )}
      {browserSession && personalError && <p role="alert">{personalError}</p>}
      {browserSession && !personal && !personalError && <p role="status">Loading preferences…</p>}
      {!browserSession && <p>Sign in with your identity provider to edit personal preferences.</p>}
      <section className="panel" aria-label="My security">
        <h2>Security</h2>
        {browserSession ? (
          <p>Use the browser session controls to renew or sign out all local Console sessions.</p>
        ) : (
          <p>Ask your console administrator to rotate or revoke your scoped credential.</p>
        )}
        {personal && (
          <dl>
            <dt>Current local session expires</dt>
            <dd>
              {new Intl.DateTimeFormat(personal.settings.locale, {
                dateStyle: 'medium',
                timeStyle: 'short',
                timeZone: personal.settings.timeZone,
              }).format(personal.session.expires)}
            </dd>
          </dl>
        )}
        {browserSession && <MySessions />}
        <Button type="button" onClick={lock}>
          Lock my console
        </Button>
      </section>
      <section className="panel" aria-label="Workspace preferences">
        <h2>Workspace preferences</h2>
        <p>
          Choose your project, tenant and environment using the current workspace context above. The
          existing session-scoped preference is retained without storing runtime credentials.
        </p>
      </section>
    </>
  );
}
