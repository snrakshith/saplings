import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { PersonalSettings } from '../../personal-settings.js';
import { InputError, object } from '../input.js';

export const defaultPersonalSettings = (): PersonalSettings => ({
  revision: 0,
  displayName: '',
  bio: '',
  jobTitle: '',
  contactEmail: '',
  avatarColor: 'slate',
  theme: 'light',
  locale: 'en-US',
  timeZone: 'UTC',
  emailNotifications: false,
});

export interface PersonalSettingsRepository {
  get(issuer: string, subject: string): PersonalSettings | Promise<PersonalSettings>;
  save(
    issuer: string,
    subject: string,
    input: unknown,
  ): PersonalSettings | Promise<PersonalSettings>;
}

export function personalSettingsKey(issuer: string, subject: string) {
  if (!issuer || !subject || issuer.length > 2048 || subject.length > 512)
    throw new InputError('Verified identity required.', 403);
  return createHash('sha256')
    .update(JSON.stringify([issuer, subject]))
    .digest('hex');
}

export function validatePersonalSettings(input: unknown): PersonalSettings {
  const value = object(input);
  const {
    revision,
    displayName,
    bio,
    jobTitle,
    contactEmail,
    avatarColor,
    theme,
    locale,
    timeZone,
    emailNotifications,
  } = value;
  if (
    Object.keys(value).length !== 10 ||
    typeof revision !== 'number' ||
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    revision >= Number.MAX_SAFE_INTEGER ||
    typeof displayName !== 'string' ||
    displayName.length > 100 ||
    [...displayName].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) ||
    typeof bio !== 'string' ||
    bio.length > 500 ||
    typeof jobTitle !== 'string' ||
    jobTitle.length > 100 ||
    [...jobTitle].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) ||
    typeof contactEmail !== 'string' ||
    contactEmail.length > 254 ||
    (contactEmail !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) ||
    (avatarColor !== 'slate' &&
      avatarColor !== 'blue' &&
      avatarColor !== 'teal' &&
      avatarColor !== 'purple') ||
    (theme !== 'light' && theme !== 'dark') ||
    typeof locale !== 'string' ||
    locale.length > 40 ||
    typeof timeZone !== 'string' ||
    timeZone.length > 80 ||
    typeof emailNotifications !== 'boolean'
  )
    throw new InputError('Invalid personal settings.');
  let canonicalLocale: string;
  let canonicalZone: string;
  try {
    const locales = Intl.getCanonicalLocales(locale);
    if (locales.length !== 1 || !Intl.DateTimeFormat.supportedLocalesOf(locales).length)
      throw Error('Unsupported locale');
    canonicalLocale = locales[0]!;
    canonicalZone = new Intl.DateTimeFormat(canonicalLocale, { timeZone }).resolvedOptions()
      .timeZone;
  } catch {
    throw new InputError('Use a supported locale and time zone.');
  }
  return {
    revision,
    displayName: displayName.trim(),
    bio: bio.trim(),
    jobTitle: jobTitle.trim(),
    contactEmail: contactEmail.trim(),
    avatarColor,
    theme,
    locale: canonicalLocale,
    timeZone: canonicalZone,
    emailNotifications,
  };
}

/** Read old rows with new defaults; all writes must still use the full validated schema. */
export function decodePersonalSettings(revision: number, stored: unknown) {
  return validatePersonalSettings({ ...defaultPersonalSettings(), ...object(stored), revision });
}

/** Stores presentation preferences, never identity claims, roles, credentials or provider tokens. */
export function sqlitePersonalSettings(db: DatabaseSync): PersonalSettingsRepository {
  db.exec(`CREATE TABLE IF NOT EXISTS console_personal_settings (
    identity_key TEXT PRIMARY KEY,
    revision INTEGER NOT NULL CHECK(revision > 0),
    settings TEXT NOT NULL CHECK(json_valid(settings))
  ) STRICT`);
  return {
    get(issuer, subject) {
      const row = db
        .prepare('SELECT revision,settings FROM console_personal_settings WHERE identity_key=?')
        .get(personalSettingsKey(issuer, subject));
      if (!row) return defaultPersonalSettings();
      return decodePersonalSettings(Number(row.revision), JSON.parse(String(row.settings)));
    },
    save(issuer, subject, input) {
      const id = personalSettingsKey(issuer, subject);
      const { revision, ...settings } = validatePersonalSettings(input);
      const next = revision + 1;
      const json = JSON.stringify(settings);
      const result =
        revision === 0
          ? db
              .prepare('INSERT INTO console_personal_settings VALUES(?,?,?) ON CONFLICT DO NOTHING')
              .run(id, next, json)
          : db
              .prepare(
                'UPDATE console_personal_settings SET revision=?,settings=? WHERE identity_key=? AND revision=?',
              )
              .run(next, json, id, revision);
      if (!result.changes) throw new InputError('Settings changed. Reload before saving.', 409);
      return { ...settings, revision: next };
    },
  };
}
