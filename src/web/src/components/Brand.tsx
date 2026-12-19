import { Link } from '@tanstack/react-router';
import { useI18n } from '../i18n/I18nProvider';

/**
 * The mark: a T woven from four bands, each one over and then under the others. Decorative: the name next to it is
 * the text. The bar of the T takes the text colour and the two greens come from the theme, so the mark follows the
 * light, dark and night surfaces without a second image.
 */
export function BrandMark({ className = 'brand-mark' }: { className?: string }) {
  return (
    <svg className={className} viewBox="4 5 56 55" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M7.2 5h5.4a3.2 3.2 0 0 1 3.2 3.2v5.6a3.2 3.2 0 0 1-3.2 3.2H7.2A3.2 3.2 0 0 1 4 13.8V8.2A3.2 3.2 0 0 1 7.2 5zM36.2 5h20.6A3.2 3.2 0 0 1 60 8.2v5.6a3.2 3.2 0 0 1-3.2 3.2H36.2a3.2 3.2 0 0 1-3.2-3.2V8.2A3.2 3.2 0 0 1 36.2 5zM7.2 20.2h20.6a3.2 3.2 0 0 1 3.2 3.2V29a3.2 3.2 0 0 1-3.2 3.2H7.2A3.2 3.2 0 0 1 4 29v-5.6a3.2 3.2 0 0 1 3.2-3.2zM51.4 20.2h5.4a3.2 3.2 0 0 1 3.2 3.2V29a3.2 3.2 0 0 1-3.2 3.2h-5.4a3.2 3.2 0 0 1-3.2-3.2v-5.6a3.2 3.2 0 0 1 3.2-3.2z"
      />
      <rect className="brand-mark-middle" x="33.6" y="20.2" width="12" height="39.8" rx="3.2" />
      <g className="brand-mark-base">
        <rect x="18.4" y="5" width="12" height="12" rx="3.2" />
        <rect x="18.4" y="34.8" width="12" height="25.2" rx="3.2" />
      </g>
    </svg>
  );
}

/**
 * The logo: the woven mark, then the product name as text. Used by `Brand`, and by any header or
 * footer that brings its own link.
 */
export function BrandLogo() {
  const { t } = useI18n();
  return (
    <>
      <BrandMark />
      <span className="brand-name">{t('app.name')}</span>
    </>
  );
}

/** The logo linking home: the app's top bar and drawer, and above the account pages' card. */
export function Brand({ className = 'shell-brand' }: { className?: string }) {
  const { t } = useI18n();
  return (
    <Link to="/" className={className} aria-label={t('app.home')}>
      <BrandLogo />
    </Link>
  );
}
