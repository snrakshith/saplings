import { requiredAriaAttributes, accessibleField } from '@saplings/sdk/accessibility';
import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { PersonalSettingsView } from '../../../personal-settings.js';
import { message } from '../../api.js';
import { personalSettingsRequest } from './personal-settings-api.js';

export function PersonalSettingsForm({
  view,
  onSaved,
}: {
  view: PersonalSettingsView;
  onSaved: (view: PersonalSettingsView) => void;
}) {
  const [draft, setDraft] = useState(view.settings);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel" aria-label="Personal presentation settings" aria-busy={busy}>
      <h2>Personal profile and preferences</h2>
      <p>These local presentation fields never change identity-provider claims or permissions.</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            const saved = await personalSettingsRequest(draft);
            setDraft(saved.settings);
            onSaved(saved);
            setNotice('Personal settings saved.');
          });
        }}
      >
        <fieldset disabled={busy}>
          <label className="field">
            Display name
            <input
              maxLength={100}
              value={draft.displayName}
              onChange={(event) => setDraft({ ...draft, displayName: event.target.value })}
            />
          </label>
          <label className="field">
            Bio
            <textarea
              maxLength={500}
              value={draft.bio}
              onChange={(event) => setDraft({ ...draft, bio: event.target.value })}
            />
          </label>
          <label className="field">
            Job title
            <input
              maxLength={100}
              value={draft.jobTitle}
              onChange={(event) => setDraft({ ...draft, jobTitle: event.target.value })}
            />
          </label>
          <label className="field">
            Contact email (local, unverified)
            <input
              {...accessibleField('personal-contact-email',{descriptionId:'personal-contact-email-help'})}
              type="email"
              maxLength={254}
              value={draft.contactEmail}
              onChange={(event) => setDraft({ ...draft, contactEmail: event.target.value })}
            />
          </label>
          <p id="personal-contact-email-help">
            Contact email is never used for sign-in, recovery, invitation verification or delivery.
          </p>
          <label className="field">
            Avatar accent
            <select
              value={draft.avatarColor}
              onChange={(event) => {
                const color = event.target.value;
                if (color === 'slate' || color === 'blue' || color === 'teal' || color === 'purple')
                  setDraft({ ...draft, avatarColor: color });
              }}
            >
              <option value="slate">Slate</option>
              <option value="blue">Blue</option>
              <option value="teal">Teal</option>
              <option value="purple">Purple</option>
            </select>
          </label>
          <label className="field">
            Theme
            <select
              value={draft.theme}
              onChange={(event) =>
                setDraft({ ...draft, theme: event.target.value === 'dark' ? 'dark' : 'light' })
              }
            >
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
          <label className="field">
            Locale
            <input
              required
              maxLength={40}
              value={draft.locale}
              onChange={(event) => setDraft({ ...draft, locale: event.target.value })}
            />
          </label>
          <label className="field">
            Time zone
            <input
              required
              maxLength={80}
              value={draft.timeZone}
              onChange={(event) => setDraft({ ...draft, timeZone: event.target.value })}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={draft.emailNotifications}
              onChange={(event) => setDraft({ ...draft, emailNotifications: event.target.checked })}
            />
            Prefer email notifications (delivery integration not enabled by this setting)
          </label>
          <Button type="submit" {...requiredAriaAttributes({name:'Save personal settings',accessibleName:true,keyboardActions:['Enter','Space'],focusStrategy:'native button',knownLimitations:[]})}>Save personal settings</Button>
          <Button
            type="button"
            onClick={() =>
              void run(async () => {
                const refreshed = await personalSettingsRequest();
                setDraft(refreshed.settings);
                onSaved(refreshed);
                setNotice('Personal settings reloaded.');
              })
            }
          >
            Reload settings
          </Button>
        </fieldset>
      </form>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
