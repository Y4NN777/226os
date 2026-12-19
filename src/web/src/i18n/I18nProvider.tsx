import { InternationalizationProvider } from '@astryxdesign/core/i18n';
import frFR from '@astryxdesign/core/locales/fr-FR.generated.js';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { readStorage, writeStorage } from '../app/storage';
import { detectLocale } from './detect';
import { locales, type Locale, type MessageKey } from './messages';
import { translate, type Params } from './translate';

/** localStorage key of the explicit language choice. */
const STORAGE_KEY = '226os.locale';

/** What `useI18n` returns. */
interface I18nValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: MessageKey, params?: Params) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

/** An explicit stored choice wins; otherwise the browser's languages decide. */
function initialLocale(): Locale {
  const stored = readStorage(STORAGE_KEY);
  const explicit = locales.find((locale) => locale === stored);
  return explicit ?? detectLocale(navigator.languages);
}

/**
 * Astryx ships its own component strings (e.g. the Button "Loading" announcement). Its French
 * file (0.7.14) lacks these strings, which would show in English.
 */
const astryxMessages = {
  'fr-FR': {
    ...frFR,
    '@astryx.codeBlock.copyFailed': 'Copie impossible',
    '@astryx.commandPalette.input.label': 'Recherche',
    '@astryx.tokenizer.create': 'Ajouter «\u00A0{value}\u00A0»',
  },
};
const astryxLocale: Record<Locale, string> = { fr: 'fr-FR', en: 'en' };

/**
 * Provides `t` and the locale, and keeps `<html lang>` equal to the locale so screen readers
 * pick the right voice. Also sets the locale of Astryx's own component strings.
 */
export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const value = useMemo<I18nValue>(
    () => ({
      locale,
      setLocale: (next) => {
        writeStorage(STORAGE_KEY, next);
        setLocaleState(next);
      },
      t: (key, params) => translate(locale, key, params),
    }),
    [locale],
  );

  return (
    <I18nContext value={value}>
      <InternationalizationProvider locale={astryxLocale[locale]} messages={astryxMessages}>
        {children}
      </InternationalizationProvider>
    </I18nContext>
  );
}

/**
 * The i18n context.
 *
 * @throws Error outside `I18nProvider`.
 */
export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error('useI18n must be used inside <I18nProvider>');
  return value;
}
