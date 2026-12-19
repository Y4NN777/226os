import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { RouterAnchor } from '../../components/RouterAnchor';
import { useI18n } from '../../i18n/I18nProvider';
import { locales, type Locale, type MessageKey } from '../../i18n/messages';
import { useResolvedTheme, useThemePreference } from '../../theme/ThemeProvider';
import { DjeliWelcome } from './DjeliWelcome';
import './landing.css';
import { Weave } from './weave';

/** Each language named in itself. */
const endonyms: Record<Locale, string> = { fr: 'Français', en: 'English' };
const REPOSITORY = 'https://github.com/Y4NN777/226os';

const areas: readonly { href: string; label: MessageKey }[] = [
  { href: '/build', label: 'landing.nav.projects' },
  { href: '/solve', label: 'landing.nav.solve' },
  { href: '/discover', label: 'landing.nav.discover' },
  { href: '/apprendre', label: 'landing.nav.learn' },
  { href: '/connect', label: 'landing.nav.connect' },
];

/** The three ribbons of the logo, on the night canvas. */
function Ribbons() {
  return (
    <svg className="lh-ribbons" viewBox="0 0 210 224" aria-hidden="true" focusable="false">
      <path
        fill="#fff"
        d="M30 84Q30 74 39 70L186 6Q196 2 203 8 208 12 208 20V40Q208 48 200 52L112 89Q104 92 96 90L82 86Q77 85 72 87L30 105Z"
      />
      <path
        fill="#86b843"
        d="M14 124Q12 112 22 107L48 95Q54 92 60 95L122 123Q130 127 130 135V158Q130 168 120 164L24 136Q15 133 14 124ZM142 127Q142 119 149 116L196 95Q208 90 208 101V118Q208 126 201 130L154 154Q142 160 142 148Z"
      />
      <path
        fill="#a9dc55"
        d="M4 186Q-2 180 6 176L24 168Q30 166 36 168L80 183Q86 185 92 182L198 137Q208 133 208 144V162Q208 169 201 172L94 218Q86 221 78 218L14 194Q8 192 4 186Z"
      />
    </svg>
  );
}

function AreaLinks() {
  const { t } = useI18n();
  return (
    <ul>
      {areas.map((area) => (
        <li key={area.href}>
          <RouterAnchor href={area.href}>{t(area.label)}</RouterAnchor>
        </li>
      ))}
    </ul>
  );
}

/**
 * The areas behind one button, where the header has no room for them in a row. A list of links that
 * follows its button, not a menu widget: Tab walks through it, Escape gives the focus back.
 */
function AreaMenu() {
  const { t } = useI18n();
  const [isOpen, setOpen] = useState(false);
  const root = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      toggle.current?.focus();
    };
    const onElsewhere = (event: Event) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('focusin', onElsewhere);
    document.addEventListener('pointerdown', onElsewhere);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('focusin', onElsewhere);
      document.removeEventListener('pointerdown', onElsewhere);
    };
  }, [isOpen]);

  return (
    <nav ref={root} className="lh-menu" aria-label={t('landing.nav.menu')}>
      <button
        ref={toggle}
        type="button"
        className="lp-btn lp-btn-quiet"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={() => {
          setOpen(!isOpen);
        }}
      >
        {t('landing.nav.menu')}
      </button>
      <div id={panelId} className="lh-panel" hidden={!isOpen}>
        <AreaLinks />
      </div>
    </nav>
  );
}

/** The landing's own header: the areas of the site and the two account entries. */
function LandingHeader() {
  const { t } = useI18n();
  return (
    <header className="lh">
      <RouterAnchor href="/" className="lh-logo" aria-label={t('landing.nav.home')}>
        <Ribbons />
        <b>Open Stack</b>
      </RouterAnchor>
      <nav className="lh-nav" aria-label={t('landing.nav.label')}>
        <AreaLinks />
      </nav>
      <AreaMenu />
      <div className="lh-actions">
        <RouterAnchor href="/connexion" className="lp-btn lp-btn-quiet">
          {t('landing.nav.signin')}
        </RouterAnchor>
        <RouterAnchor href="/inscription" className="lp-btn">
          {t('landing.nav.signup')}
        </RouterAnchor>
      </div>
    </header>
  );
}

/** The closing invitation, on the same cloth as the footer below it. */
function Closing() {
  const { t } = useI18n();
  const title = useId();
  return (
    <section aria-labelledby={title}>
      <h2 id={title}>{t('landing.end.title')}</h2>
      <div className="lp-actions">
        <RouterAnchor href="/inscription" className="lp-btn">
          {t('landing.nav.signup')}
        </RouterAnchor>
        <RouterAnchor href="/build" className="lp-btn lp-btn-quiet">
          {t('landing.hero.projects')}
        </RouterAnchor>
      </div>
    </section>
  );
}

function ThemeSwitch() {
  const { t } = useI18n();
  const { setMode } = useThemePreference();
  const isDark = useResolvedTheme() === 'dark';
  return (
    <button
      type="button"
      onClick={() => {
        setMode(isDark ? 'light' : 'dark');
      }}
    >
      {t(isDark ? 'landing.nav.themeLight' : 'landing.nav.themeDark')}
    </button>
  );
}

function LanguageSwitch() {
  const { t, locale, setLocale } = useI18n();
  return (
    <span role="group" aria-label={t('landing.footer.language')} className="lf-languages">
      {locales.map((option) => (
        <button
          key={option}
          type="button"
          lang={option}
          aria-pressed={locale === option}
          onClick={() => {
            setLocale(option);
          }}
        >
          {endonyms[option]}
        </button>
      ))}
    </span>
  );
}

/** One line: the name, the documents that exist, then the language and the theme. */
function LandingFooter({ legal }: { legal?: ReactNode }) {
  const { t } = useI18n();
  return (
    <footer className="lf">
      <b>Open Stack</b>
      {legal}
      <a href={REPOSITORY} target="_blank" rel="noopener noreferrer">
        {t('landing.footer.source')}
        <span className="lp-sr"> {t('shell.newTab')}</span>
      </a>
      <span>{t('landing.footer.licence')}</span>
      <LanguageSwitch />
      <ThemeSwitch />
    </footer>
  );
}

/**
 * The page frame of `/` for a visitor: its own header, closing band and footer around the content.
 * `legal` takes the links and buttons of the privacy pages, as direct children of the footer line.
 * `consentDecided` is false while the choice about optional cookies is still asked on the page.
 */
export function LandingLayout({
  legal,
  consentDecided,
  children,
}: {
  legal?: ReactNode;
  consentDecided?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="lp">
      <LandingHeader />
      <main id="contenu">{children}</main>
      <div className="lp-end lp-dark">
        <Weave name="Open Stack" className="lp-end-weave" width={520} height={420} />
        <Closing />
        <LandingFooter legal={legal} />
      </div>
      <DjeliWelcome {...(consentDecided === undefined ? {} : { consentDecided })} />
    </div>
  );
}
