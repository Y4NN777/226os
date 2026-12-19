import { Link } from '@tanstack/react-router';
import { useI18n } from '../i18n/I18nProvider';

/**
 * The three ribbons of the mark (mockup `MARQUE`). Decorative: the name next to it is the text.
 * The first ribbon takes the text colour, the two greens come from the theme, so the mark follows
 * the light, dark and night surfaces without a second image.
 */
export function BrandMark({ className = 'brand-mark' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 210 224" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M30 84Q30 74 39 70L186 6Q196 2 203 8 208 12 208 20V40Q208 48 200 52L112 89Q104 92 96 90L82 86Q77 85 72 87L30 105Z"
      />
      <g className="brand-mark-middle">
        <path d="M14 124Q12 112 22 107L48 95Q54 92 60 95L122 123Q130 127 130 135V158Q130 168 120 164L24 136Q15 133 14 124Z" />
        <path d="M142 127Q142 119 149 116L196 95Q208 90 208 101V118Q208 126 201 130L154 154Q142 160 142 148Z" />
      </g>
      <path
        className="brand-mark-base"
        d="M4 186Q-2 180 6 176L24 168Q30 166 36 168L80 183Q86 185 92 182L198 137Q208 133 208 144V162Q208 169 201 172L94 218Q86 221 78 218L14 194Q8 192 4 186Z"
      />
    </svg>
  );
}

/**
 * The logo: the ribbons, then the product name as text. Used by `Brand`, and by any header or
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
