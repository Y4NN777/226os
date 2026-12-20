import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { BrandMark } from '../../components/Brand';
import { RouterAnchor } from '../../components/RouterAnchor';
import { useI18n } from '../../i18n/I18nProvider';
import { locales, type Locale, type MessageKey } from '../../i18n/messages';
import { useResolvedTheme, useThemePreference } from '../../theme/ThemeProvider';
import { DjeliWelcome } from './DjeliWelcome';
import './landing.css';
import { Weave } from './weave';

/** Each language named in itself. */
const endonyms: Record<Locale, string> = { fr: 'Français', en: 'English' };
const REPOSITORY = 'https://github.com/Y4NN777/Tiseo';

const areas: readonly { href: string; label: MessageKey }[] = [
  { href: '/build', label: 'landing.nav.projects' },
  { href: '/solve', label: 'landing.nav.solve' },
  { href: '/discover', label: 'landing.nav.discover' },
  { href: '/apprendre', label: 'landing.nav.learn' },
  { href: '/connect', label: 'landing.nav.connect' },
];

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
        <BrandMark className="lh-mark" />
        <b>Tiseo</b>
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
      <b>Tiseo</b>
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
        <Weave name="Tiseo" className="lp-end-weave" width={520} height={420} />
        <Closing />
        <LandingFooter legal={legal} />
      </div>
      <DjeliWelcome {...(consentDecided === undefined ? {} : { consentDecided })} />
    </div>
  );
}
