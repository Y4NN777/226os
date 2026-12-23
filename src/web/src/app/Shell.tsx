import { AppShell, useAppShellMobile } from '@astryxdesign/core/AppShell';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import {
  DropdownMenu,
  DropdownMenuDivider,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from '@astryxdesign/core/DropdownMenu';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { MobileNav } from '@astryxdesign/core/MobileNav';
import {
  SideNav,
  SideNavItem,
  SideNavRenderContext,
  SideNavSection,
} from '@astryxdesign/core/SideNav';
import { TopNav } from '@astryxdesign/core/TopNav';
import { VisuallyHidden } from '@astryxdesign/core/VisuallyHidden';
import { Outlet, useRouterState } from '@tanstack/react-router';
import { useSyncExternalStore } from 'react';
import { Avatar } from '../components/Avatar';
import { Brand } from '../components/Brand';
import { personName } from '../components/personName';
import { RouterAnchor } from '../components/RouterAnchor';
import {
  EditIcon,
  FlagIcon,
  GlobeIcon,
  LogInIcon,
  LogOutIcon,
  MenuIcon,
  LightbulbIcon,
  SettingsIcon,
  SlidersIcon,
  UserIcon,
  UserPlusIcon,
} from '../components/icons';
import { AssistantButton, AssistantPanel } from '../features/assistant/AssistantHost';
import { AssistantProvider, useAssistant } from '../features/assistant/AssistantProvider';
import { LandingLayout } from '../features/landing/LandingChrome';
import { useConsentDecided } from '../features/consent/useConsent';
import { LegalFooterItems, LegalLinks } from '../features/legal/LegalLinks';
import { SearchField } from '../features/search/SearchField';
import { useI18n } from '../i18n/I18nProvider';
import { locales, type Locale } from '../i18n/messages';
import { useThemePreference, type ThemeMode } from '../theme/ThemeProvider';
import {
  bottomNavItems,
  isCurrent,
  navItems,
  contributeUrl,
  licenceUrl,
  railQuery,
  type NavItem,
} from './navigation';
import { Bell } from '../features/notifications/Bell';
import { useSession, useSignOut } from './session';

const endonyms: Record<Locale, string> = { fr: 'Français', en: 'English' };
const themeModes: readonly ThemeMode[] = ['light', 'dark', 'system'];

/** The site search, once: centred on a desktop, beside the account on a phone. */
function SearchSlot({ on }: { on: 'desktop' | 'phone' }) {
  const { isMobile } = useAppShellMobile();
  return isMobile === (on === 'phone') ? <SearchField isPhone={isMobile} /> : null;
}

/** The language choice: radios, so the current one is exposed as checked, not only drawn. */
function LanguageGroup() {
  const { t, locale, setLocale } = useI18n();
  return (
    <DropdownMenuGroup title={t('account.language')}>
      <DropdownMenuRadioGroup
        label={t('account.language')}
        value={locale}
        onChange={(value) => {
          const next = locales.find((option) => option === value);
          if (next) setLocale(next);
        }}
      >
        {locales.map((option) => (
          <DropdownMenuRadioItem key={option} value={option} label={endonyms[option]} />
        ))}
      </DropdownMenuRadioGroup>
    </DropdownMenuGroup>
  );
}

function ThemeGroup() {
  const { t } = useI18n();
  const { mode, setMode } = useThemePreference();
  return (
    <DropdownMenuGroup title={t('account.theme')}>
      <DropdownMenuRadioGroup
        label={t('account.theme')}
        value={mode}
        onChange={(value) => {
          const next = themeModes.find((option) => option === value);
          if (next) setMode(next);
        }}
      >
        {themeModes.map((option) => (
          <DropdownMenuRadioItem
            key={option}
            value={option}
            label={t(`settings.theme.${option}`)}
          />
        ))}
      </DropdownMenuRadioGroup>
    </DropdownMenuGroup>
  );
}

function PreferencesMenu() {
  const { t } = useI18n();
  return (
    <DropdownMenu
      alignment="end"
      hasChevron={false}
      renderTrigger={(props) => (
        <IconButton
          {...props}
          variant="ghost"
          label={t('account.prefs')}
          icon={<Icon icon={GlobeIcon} size="md" />}
        />
      )}
    >
      <LanguageGroup />
      <DropdownMenuDivider />
      <ThemeGroup />
      <DropdownMenuDivider />
      <DropdownMenuItem label={t('account.settings')} href="/parametres" />
    </DropdownMenu>
  );
}

function AccountArea({ onSignOut }: { onSignOut: () => void }) {
  const { t } = useI18n();
  const { isMobile } = useAppShellMobile();
  const session = useSession();
  if (session.isPending) return null;
  const user = session.data?.authenticated ? session.data.user : null;
  if (user) {
    return (
      <DropdownMenu
        alignment="end"
        hasChevron={false}
        renderTrigger={(props) => (
          <IconButton
            {...props}
            variant="ghost"
            label={personName(user).name}
            icon={<Avatar name={personName(user).name} size="md" />}
          />
        )}
      >
        <DropdownMenuItem label={t('account.profile')} href={`/profils/${user.username}`} />
        <DropdownMenuItem label={t('account.write')} href="/ecrire" />
        <DropdownMenuItem label={t('follow.title')} href="/suivis" />
        {user.roles.includes('moderator') ? (
          <DropdownMenuItem label={t('moderation.title')} href="/moderation" />
        ) : null}
        <DropdownMenuItem label={t('account.settings')} href="/parametres" />
        <DropdownMenuDivider />
        <LanguageGroup />
        <DropdownMenuDivider />
        <ThemeGroup />
        <DropdownMenuDivider />
        <DropdownMenuItem label={t('account.signOut')} onClick={onSignOut} />
      </DropdownMenu>
    );
  }
  if (isMobile) {
    return (
      <Button
        className="shell-sign-up"
        label={t('account.signUp')}
        href="/inscription"
        variant="primary"
      />
    );
  }
  return (
    <>
      <PreferencesMenu />
      <span className="shell-auth">
        <Button label={t('account.signIn')} href="/connexion" variant="ghost" />
        <Button label={t('account.signUp')} href="/inscription" variant="primary" />
      </span>
    </>
  );
}

/**
 * « Trouver une solution » for members: the solve page opens its ask
 * view on `#ask`. Below 1024px only the plus icon shows; the label stays the accessible name.
 */
function AskButton() {
  const { t } = useI18n();
  const session = useSession();
  if (!session.data?.authenticated) return null;
  return (
    <Button
      label={t('shell.ask')}
      href="/solve#ask"
      variant="primary"
      className="shell-ask"
      icon={<Icon icon={LightbulbIcon} size="md" />}
    >
      <span className="shell-ask-label">{t('shell.ask')}</span>
    </Button>
  );
}

function NavEntry({ item, pathname }: { item: NavItem; pathname: string }) {
  const { t } = useI18n();
  if (!item.to) {
    // Not built yet: named, marked « Bientôt », never a dead link.
    return (
      <SideNavItem
        label={t(item.label)}
        icon={item.icon}
        isDisabled
        endContent={<span className="nav-soon">{t('nav.soon')}</span>}
      />
    );
  }
  return (
    <SideNavItem
      label={t(item.label)}
      icon={item.icon}
      href={item.to}
      isSelected={isCurrent(pathname, item.to)}
    />
  );
}

/** The areas as one untitled list; the sidebar and the phone drawer both render it. */
export function NavEntries({ items, pathname }: { items: readonly NavItem[]; pathname: string }) {
  const { t } = useI18n();
  return (
    <SideNavSection title={t('nav.label')} isHeaderHidden>
      {items.map((item) => (
        <NavEntry key={item.label} item={item} pathname={pathname} />
      ))}
    </SideNavSection>
  );
}

function subscribeRail(notify: () => void) {
  const query = window.matchMedia(railQuery);
  query.addEventListener('change', notify);
  return () => {
    query.removeEventListener('change', notify);
  };
}

/** Whether the viewport is in the tablet range, where the navigation is an icon rail. */
function useIsRail() {
  return useSyncExternalStore(
    subscribeRail,
    () => window.matchMedia(railQuery).matches,
    () => false,
  );
}

/** Tablet rail: the areas as icons over a short label. */
function RailNav({ pathname }: { pathname: string }) {
  const { t } = useI18n();
  return (
    <nav aria-label={t('nav.label')} className="shell-rail">
      {[...navItems, settingsItem].map((item) => {
        const Glyph = item.icon;
        const label = <span>{t(item.label)}</span>;
        if (!item.to) {
          return (
            <span key={item.label} className="shell-rail-item" aria-disabled="true">
              <Glyph />
              {label}
            </span>
          );
        }
        return (
          <RouterAnchor
            key={item.label}
            href={item.to}
            className="shell-rail-item"
            aria-current={isCurrent(pathname, item.to) ? 'page' : undefined}
          >
            <Glyph />
            {label}
          </RouterAnchor>
        );
      })}
    </nav>
  );
}

/** The public landing (`/` for a visitor) has its own header and footer, and no app navigation. */
function useIsLanding() {
  const session = useSession();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  if (pathname !== '/') return false;
  if (session.isPending) return null;
  return !session.data?.authenticated;
}

/** « Paramètres » closes the menu. */
const settingsItem: NavItem = {
  label: 'account.settings',
  icon: SlidersIcon,
  to: '/parametres',
};

function PrimaryNav({ isDrawer = false }: { isDrawer?: boolean }) {
  const { t } = useI18n();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const isRail = useIsRail();
  if (isRail && !isDrawer) return <RailNav pathname={pathname} />;
  const entries = <NavEntries items={navItems} pathname={pathname} />;
  // The drawer has the settings among the account entries.
  if (isDrawer) {
    return <SideNavRenderContext value="drawer-content">{entries}</SideNavRenderContext>;
  }
  return (
    <SideNav
      aria-label={t('nav.label')}
      className="shell-sidenav"
      footer={<NavEntry item={settingsItem} pathname={pathname} />}
    >
      {entries}
    </SideNav>
  );
}

/** The account entries at the end of the phone drawer: the top bar has no room for them. */
function DrawerAccount({ onSignOut }: { onSignOut: () => void }) {
  const { t } = useI18n();
  const session = useSession();
  if (session.isPending) return null;
  const user = session.data?.authenticated ? session.data.user : null;
  return (
    <>
      <SideNavSection title={t('shell.account')} isHeaderHidden>
        {user ? (
          <>
            <SideNavItem
              label={t('account.profile')}
              icon={UserIcon}
              href={`/profils/${user.username}`}
            />
            <SideNavItem label={t('account.write')} icon={EditIcon} href="/ecrire" />
            {user.roles.includes('moderator') ? (
              <SideNavItem label={t('moderation.title')} icon={FlagIcon} href="/moderation" />
            ) : null}
            <SideNavItem label={t('account.settings')} icon={SettingsIcon} href="/parametres" />
            <SideNavItem label={t('account.signOut')} icon={LogOutIcon} onClick={onSignOut} />
          </>
        ) : (
          <>
            <SideNavItem label={t('account.signIn')} icon={LogInIcon} href="/connexion" />
            <SideNavItem label={t('account.signUp')} icon={UserPlusIcon} href="/inscription" />
            <SideNavItem label={t('account.settings')} icon={SettingsIcon} href="/parametres" />
          </>
        )}
      </SideNavSection>
      {!user ? (
        <div className="shell-drawer-preferences">
          <PreferencesMenu />
        </div>
      ) : null}
    </>
  );
}

/**
 * Phone bottom bar: Accueil, Projets, Résoudre, Découvrir, then
 * « Plus », which opens the drawer with the rest. Only below the shell's phone breakpoint.
 */
function BottomNav() {
  const { t } = useI18n();
  const { isMobile, isMobileNavOpen, mobileNavId, toggleMobileNav } = useAppShellMobile();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  if (!isMobile) return null;
  return (
    <nav aria-label={t('shell.bottomNav')} className="shell-bottom-nav">
      {bottomNavItems.map((item) => {
        const Glyph = item.icon;
        return (
          <RouterAnchor
            key={item.to}
            href={item.to}
            className="shell-bottom-item"
            aria-current={isCurrent(pathname, item.to) ? 'page' : undefined}
          >
            <Glyph />
            <span>{t(item.label)}</span>
          </RouterAnchor>
        );
      })}
      <button
        type="button"
        className="shell-bottom-item"
        aria-expanded={isMobileNavOpen}
        aria-controls={mobileNavId}
        onClick={toggleMobileNav}
      >
        <MenuIcon />
        <span>{t('shell.more')}</span>
      </button>
    </nav>
  );
}

/** A document of the public repository: a new tab, said in the link for a screen reader. */
function ProjectLink({ href, children }: { href: string; children: string }) {
  const { t } = useI18n();
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <VisuallyHidden> {t('shell.newTab')}</VisuallyHidden>
    </a>
  );
}

/** « Tiseo », the project documents that exist, the legal pages and the cookie choice. */
function SiteFooter() {
  const { t } = useI18n();
  return (
    <footer className="shell-footer">
      <span className="shell-footer-name">{t('app.name')}</span>
      <ul className="shell-footer-links" aria-label={t('shell.footer')}>
        <li>
          <ProjectLink href={contributeUrl}>{t('shell.footer.contribute')}</ProjectLink>
        </li>
        <LegalLinks />
        <li>
          <ProjectLink href={licenceUrl}>{t('shell.footer.licence')}</ProjectLink>
        </li>
      </ul>
    </footer>
  );
}

/** App chrome for every page except the standalone account pages. */
export function Shell() {
  return (
    <AssistantProvider>
      <ShellFrame />
    </AssistantProvider>
  );
}

function ShellFrame() {
  const { t } = useI18n();
  const signOut = useSignOut();
  const onSignOut = () => {
    signOut.mutate();
  };
  const isLanding = useIsLanding();
  const consentDecided = useConsentDecided();
  const assistant = useAssistant();
  // The identity of `/` is intentionally undecided until the session is known. Rendering only
  // the route's loading state inside this neutral frame prevents either chrome from flashing.
  if (isLanding === null) {
    return (
      <main className="shell-neutral-frame">
        <Outlet />
      </main>
    );
  }
  // The public landing has its own header and footer, not the app's.
  if (isLanding) {
    return (
      <LandingLayout legal={<LegalFooterItems />} consentDecided={consentDecided}>
        <Outlet />
      </LandingLayout>
    );
  }
  return (
    <>
      <AppShell
        height="auto"
        variant="wash"
        contentPadding={0}
        className={assistant.isOpen ? 'shell shell-with-assistant' : 'shell'}
        banner={
          signOut.isError ? (
            <Banner status="error" title={t('account.signOutFailed')} container="section" />
          ) : undefined
        }
        topNav={
          <TopNav
            label={t('nav.top')}
            className="shell-topnav"
            heading={<Brand />}
            centerContent={<SearchSlot on="desktop" />}
            endContent={
              <span className="shell-actions">
                <SearchSlot on="phone" />
                <AskButton />
                <Bell />
                <AccountArea onSignOut={onSignOut} />
              </span>
            }
          />
        }
        sideNav={<PrimaryNav />}
        mobileNav={{
          // No top-bar hamburger on a phone: « Plus » in the bottom bar opens the drawer.
          hasToggle: false,
          // The same links in a drawer that is a modal dialog for assistive technology as well.
          content: (
            <MobileNav aria-modal="true" side="start" header={<Brand />}>
              <PrimaryNav isDrawer />
              <SideNavRenderContext value="drawer-content">
                <DrawerAccount onSignOut={onSignOut} />
              </SideNavRenderContext>
            </MobileNav>
          ),
        }}
      >
        <div className="shell-page">
          <Outlet />
        </div>
        <BottomNav />
      </AppShell>
      <SiteFooter />
      <AssistantButton />
      <AssistantPanel />
    </>
  );
}
