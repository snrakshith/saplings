import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { createI18n } from '@saplings/uikit/utils/i18n';

type Locale = 'en' | 'es';
const messages = {
  en: {
    nav: {
      home: 'Home',
      onboarding: 'Get started',
      dashboard: 'Capabilities',
      services: 'Services',
      providers: 'Providers',
      catalog: 'SDK catalog',
      activity: 'Activity',
      settings: 'Settings',
      login: 'Identity',
      category: 'Application',
    },
    language: 'Language',
  },
  es: {
    nav: {
      home: 'Inicio',
      onboarding: 'Empezar',
      dashboard: 'Capacidades',
      services: 'Servicios',
      providers: 'Proveedores',
      catalog: 'Catálogo del SDK',
      activity: 'Actividad',
      settings: 'Configuración',
      login: 'Identidad',
      category: 'Aplicación',
    },
    language: 'Idioma',
  },
};
const initialLocale = (): Locale => {
  try {
    return localStorage.getItem('saplings-locale') === 'es' ? 'es' : 'en';
  } catch {
    return 'en';
  }
};
const LocaleContext = createContext<{
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: string) => string;
} | null>(null);
export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, change] = useState<Locale>(initialLocale);
  const setLocale = useCallback((next: Locale) => {
    change(next);
    try {
      localStorage.setItem('saplings-locale', next);
    } catch {
      /* Storage can be unavailable. */
    }
  }, []);
  const i18n = useMemo(() => createI18n({ locale, fallbackLocale: 'en', messages }), [locale]);
  const value = useMemo(
    () => ({ locale, setLocale, t: (key: string) => i18n.t(key) }),
    [locale, setLocale, i18n],
  );
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}
export function useLocale() {
  const value = useContext(LocaleContext);
  if (!value) throw new Error('useLocale requires LocaleProvider');
  return value;
}
