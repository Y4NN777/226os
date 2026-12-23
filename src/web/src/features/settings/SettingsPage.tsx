import { Link } from '@astryxdesign/core/Link';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { VStack } from '@astryxdesign/core/VStack';
import { useLocation } from '@tanstack/react-router';
import { useEffect, useRef, type ReactNode } from 'react';
import { useSession } from '../../app/session';
import { ErrorState } from '../../components/ErrorState';
import {
  BellIcon,
  EyeIcon,
  FileTextIcon,
  GlobeIcon,
  SunIcon,
  UserIcon,
  type SvgIcon,
} from '../../components/icons';
import { LoadingState } from '../../components/LoadingState';
import { PageHeader } from '../../components/PageHeader';
import { personName } from '../../components/personName';
import { RouterAnchor } from '../../components/RouterAnchor';
import { Section } from '../../components/Section';
import { useI18n } from '../../i18n/I18nProvider';
import { isLocale, locales, type MessageKey } from '../../i18n/messages';
import { useThemePreference, type ThemeMode } from '../../theme/ThemeProvider';
import { NotificationChoices } from '../notifications/NotificationChoices';
import { DisplayNameForm } from './DisplayNameForm';
import { FieldAudiences } from './FieldAudiences';
import { ProfileFields } from './ProfileFields';
import { ProfileVisibility } from './ProfileVisibility';
import { SettingRow, SettingRows } from './SettingRow';
import { useMe } from './useMe';
import { YourData } from './YourData';
import './settings.css';

/** Theme choices, in radio order. */
const themeModes = ['light', 'dark', 'system'] as const satisfies readonly ThemeMode[];

/** Narrows a radio value to a theme mode. */
function isThemeMode(value: string): value is ThemeMode {
  return (themeModes as readonly string[]).includes(value);
}

/**
 * What only an account has: a visitor is asked to sign in, and comes back to the settings. The address keeps the
 * section; the sign-in page only takes a path.
 */
function MembersOnly({ children, invite }: { children: ReactNode; invite: MessageKey }) {
  const { t } = useI18n();
  const session = useSession();
  if (session.isPending) return <LoadingState rows={2} />;
  if (session.data?.authenticated !== true) {
    return (
      <Link href="/connexion?next=%2Fparametres" isStandalone>
        {t(invite)}
      </Link>
    );
  }
  return children;
}

/** The e-mail, the way people see the member, the password and the way to the public profile. */
function Account() {
  const { t } = useI18n();
  const me = useMe();
  if (me.isPending) return <LoadingState rows={2} />;
  if (me.isError) return <ErrorState error={me.error} onRetry={() => void me.refetch()} />;
  const { account, profile } = me.data;
  const { name, handle } = personName(profile);
  return (
    <SettingRows>
      <SettingRow
        label={t('settings.account.email')}
        value={`${account.email} · ${t(account.email_verified ? 'settings.account.email.yes' : 'settings.account.email.no')}`}
      />
      <SettingRow
        label={t('settings.seen.label')}
        value={handle ? `${name} · ${handle}` : name}
        action={t('settings.row.edit')}
      >
        {() => <DisplayNameForm profile={profile} />}
      </SettingRow>
      <SettingRow
        label={t('settings.account.password')}
        value={t('settings.account.password.hint')}
        action={t('settings.row.edit')}
        href="/mot-de-passe-oublie"
      />
      <SettingRow
        label={t('settings.account.profile')}
        value={t('settings.account.profile.hint')}
        action={t('settings.row.edit')}
        href="/parametres#profil"
      />
    </SettingRows>
  );
}

/** The theme and the language, kept on this device. */
function Appearance() {
  const { t, locale, setLocale } = useI18n();
  const { mode, setMode } = useThemePreference();
  return (
    <SettingRows>
      <SettingRow
        label={t('settings.theme.label')}
        value={t('settings.onDevice')}
        control={
          <SegmentedControl
            label={t('settings.theme.label')}
            value={mode}
            onChange={(value) => {
              if (isThemeMode(value)) setMode(value);
            }}
          >
            {themeModes.map((option) => (
              <SegmentedControlItem
                key={option}
                value={option}
                label={t(`settings.theme.${option}`)}
              />
            ))}
          </SegmentedControl>
        }
      />
      <SettingRow
        label={t('settings.language.label')}
        value={t('settings.onDevice')}
        control={
          <SegmentedControl
            label={t('settings.language.label')}
            value={locale}
            onChange={(value) => {
              if (isLocale(value)) setLocale(value);
            }}
          >
            {locales.map((option) => (
              <SegmentedControlItem
                key={option}
                value={option}
                label={t(`settings.language.${option}`)}
              />
            ))}
          </SegmentedControl>
        }
      />
    </SettingRows>
  );
}

/** The sections, in the order of the menu. The ids are stable: other pages link to `/parametres#<id>`. */
const sections = [
  { id: 'compte', title: 'settings.section.account', icon: UserIcon },
  { id: 'profil', title: 'settings.section.profile', icon: GlobeIcon },
  { id: 'confidentialite', title: 'settings.section.privacy', icon: EyeIcon },
  { id: 'notifications', title: 'notice.title', icon: BellIcon },
  { id: 'apparence', title: 'settings.section.appearance', icon: SunIcon },
  { id: 'donnees', title: 'settings.section.data', icon: FileTextIcon },
] as const satisfies readonly { id: string; title: MessageKey; icon: SvgIcon }[];
type SectionId = (typeof sections)[number]['id'];

/** Other anchors that links and bookmarks carry, with the section that answers them. */
const moved: Record<string, SectionId> = { liens: 'profil', preferences: 'apparence' };

const contents: Record<SectionId, ReactNode> = {
  compte: (
    <MembersOnly invite="settings.name.signIn">
      <Account />
    </MembersOnly>
  ),
  profil: (
    <MembersOnly invite="settings.profile.signIn">
      <ProfileFields />
    </MembersOnly>
  ),
  confidentialite: (
    <VStack gap={6}>
      <ProfileVisibility />
      <FieldAudiences />
    </VStack>
  ),
  notifications: (
    <MembersOnly invite="notice.set.signIn">
      <NotificationChoices />
    </MembersOnly>
  ),
  apparence: <Appearance />,
  donnees: <YourData />,
};

/**
 * `/parametres`: the menu at the left, one section at a time at its side. The section is in the
 * address, so a link from another page opens the right one.
 */
export function SettingsPage() {
  const { t } = useI18n();
  const hash = useLocation({ select: (location) => location.hash });
  const asked = moved[hash] ?? hash;
  const current = sections.find((section) => section.id === asked) ?? sections[0];
  const menu = useRef<HTMLElement>(null);

  // On a phone the menu is one row that scrolls: the open section stays in sight.
  useEffect(() => {
    const row = menu.current;
    const open = row?.querySelector<HTMLElement>('[aria-current]');
    if (row && open) {
      row.scrollLeft = open.offsetLeft - row.offsetLeft - (row.clientWidth - open.offsetWidth) / 2;
    }
  }, [current.id]);

  return (
    <div className="ui-page settings-page">
      <PageHeader title={t('settings.title')} />
      <div className="settings-layout">
        <nav ref={menu} className="settings-nav" aria-label={t('settings.nav')}>
          {sections.map(({ id, title, icon: Glyph }) => (
            <RouterAnchor
              key={id}
              href={`/parametres#${id}`}
              {...(id === current.id ? { 'aria-current': 'page' as const } : {})}
            >
              <Glyph />
              {t(title)}
            </RouterAnchor>
          ))}
        </nav>
        <Section key={current.id} title={t(current.title)} isPanel>
          {contents[current.id]}
        </Section>
      </div>
    </div>
  );
}
