import { Link } from '@astryxdesign/core/Link';
import { useI18n } from '../../i18n/I18nProvider';
import type { MessageKey } from '../../i18n/messages';
import { openConsentDialog } from '../consent/useConsent';
import './legal.css';

const pages: readonly { href: string; label: MessageKey }[] = [
  { href: '/aide', label: 'help.title' },
  { href: '/confidentialite', label: 'legal.privacy.title' },
  { href: '/conditions', label: 'legal.terms.title' },
  { href: '/cookies', label: 'legal.cookies.title' },
];

/** The button that opens the cookie choice again, drawn as one of the links beside it. */
function CookieChoiceButton() {
  const { t } = useI18n();
  return (
    <button type="button" className="legal-choice" onClick={openConsentDialog}>
      {t('consent.dialog.title')}
    </button>
  );
}

/**
 * The legal part of every footer: the help, the three legal pages, then the cookie choice. Bare links and button,
 * for a footer that lays out its own row (the landing's `legal` slot).
 */
export function LegalFooterItems() {
  const { t } = useI18n();
  return (
    <>
      {pages.map((page) => (
        <Link key={page.href} href={page.href}>
          {t(page.label)}
        </Link>
      ))}
      <CookieChoiceButton />
    </>
  );
}

/** The same as list items, for a footer that brings its own `<ul>`. */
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
        <CookieChoiceButton />
      </li>
    </>
  );
}
