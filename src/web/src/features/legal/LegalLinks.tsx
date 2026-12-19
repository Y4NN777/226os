import { Link } from '@astryxdesign/core/Link';
import { useI18n } from '../../i18n/I18nProvider';
import type { MessageKey } from '../../i18n/messages';
import { openConsentDialog } from '../consent/useConsent';
import './legal.css';

const pages: readonly { href: string; label: MessageKey }[] = [
  { href: '/confidentialite', label: 'legal.privacy.title' },
  { href: '/conditions', label: 'legal.terms.title' },
  { href: '/cookies', label: 'legal.cookies.title' },
];

/**
 * The legal part of every footer, as list items: the three pages, then the button that opens the
 * cookie choice again. The footer brings its own `<ul>`.
 */
export function LegalLinks() {
  const { t } = useI18n();
  return (
    <>
      {pages.map((page) => (
        <li key={page.href}>
          <Link href={page.href}>{t(page.label)}</Link>
        </li>
      ))}
      <li>
        <button type="button" className="legal-choice" onClick={openConsentDialog}>
          {t('consent.dialog.title')}
        </button>
      </li>
    </>
  );
}
