import type { PersonalSettings, PersonalSettingsView } from '../../../personal-settings.js';
import { browserMutationHeaders, ConsoleError } from '../../api.js';

export async function personalSettingsRequest(
  settings?: PersonalSettings,
  signal?: AbortSignal,
): Promise<PersonalSettingsView> {
  const response = await fetch('/auth/my-settings', {
    method: settings ? 'PUT' : 'GET',
    headers: settings
      ? { ...(await browserMutationHeaders()), 'Content-Type': 'application/json' }
      : { 'X-Saplings-Console-Session': '1' },
    body: settings ? JSON.stringify(settings) : undefined,
    cache: 'no-store',
    redirect: 'error',
    signal,
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw new ConsoleError(detail.error ?? 'Personal settings unavailable.', response.status);
  }
  return response.json();
}
