import { useCallback } from 'react';
import { useI18n } from '../../i18n/I18nProvider';

/** Writes the size of a text once stored in UTF-8, in the units of the limits shown by the form (1 ko = 1000 o). */
export function useFileSize(): (...texts: readonly string[]) => string {
  const { t, locale } = useI18n();
  return useCallback(
    (...texts) => {
      const encoder = new TextEncoder();
      const bytes = texts.reduce((sum, text) => sum + encoder.encode(text).length, 0);
      const number = (value: number) =>
        new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value);
      if (bytes < 1000) return t('setups.size.b', { n: number(bytes) });
      return bytes < 999_950
        ? t('setups.size.kb', { n: number(bytes / 1000) })
        : t('setups.size.mb', { n: number(bytes / 1_000_000) });
    },
    [t, locale],
  );
}
