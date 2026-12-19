import {
  BookIcon,
  CompassIcon,
  HammerIcon,
  HelpIcon,
  HomeIcon,
  UsersIcon,
  type SvgIcon,
} from '../components/icons';
import type { MessageKey } from '../i18n/messages';

/** One sidebar, drawer or bottom-bar entry. */
export interface NavItem {
  label: MessageKey;
  /** Drawn before the label; decorative, the label names the link. */
  icon: SvgIcon;
  /** Route path when live; absent while the area is not built ("Bientôt", never a dead link). */
  to?: string;
}

/** A live navigation entry: one with a route. */
export type LiveNavItem = NavItem & { to: string };

/** Whether `to` is the current area: the home only on `/`, any other area on its subpaths too. */
export function isCurrent(pathname: string, to: string) {
  return to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`);
}

/**
 * The site in one flat list (mockup `NAV`): the home, the projects, then the other areas. The
 * sidebar, the rail, the drawer and the quick search read it. The projects keep their address.
 */
export const navItems: readonly LiveNavItem[] = [
  { label: 'nav.home', icon: HomeIcon, to: '/' },
  { label: 'nav.build', icon: HammerIcon, to: '/build' },
  { label: 'nav.solve', icon: HelpIcon, to: '/solve' },
  { label: 'nav.discover', icon: CompassIcon, to: '/discover' },
  { label: 'nav.learn', icon: BookIcon, to: '/apprendre' },
  { label: 'nav.connect', icon: UsersIcon, to: '/connect' },
];

/** The prototype's tablet range, where the sidebar becomes an icon rail (92px). */
export const railQuery = '(min-width: 768px) and (max-width: 1023px)';

/**
 * The phone bottom bar: the first four areas, then « Plus », whose drawer holds the others, the
 * account and the preferences.
 */
export const bottomNavItems = navItems.slice(0, 4);

const repository = 'https://github.com/Y4NN777/226os/blob/main';

/**
 * Footer links (prototype `footer.*`) that point at a document that exists in the public
 * repository. The prototype's code of conduct and privacy links have no document yet: left out.
 */
export const projectLinks: readonly { label: MessageKey; href: string }[] = [
  { label: 'shell.footer.licence', href: `${repository}/LICENSE` },
  { label: 'shell.footer.contribute', href: `${repository}/CONTRIBUTING.md` },
];
