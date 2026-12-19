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

/** Whether `to` is the current area: the home only on `/`, any other area on its subpaths too.
 * A question belongs to « Résoudre » and a profile to Connect, whatever their own address. */
export function isCurrent(pathname: string, to: string) {
  if (to === '/solve' && pathname.startsWith('/questions/')) return true;
  if (to === '/connect' && pathname.startsWith('/profils/')) return true;
  return to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`);
}

/**
 * The site in one flat list: the home, the projects, then the other areas. The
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

/** The tablet range, where the sidebar becomes an icon rail (92px). */
export const railQuery = '(min-width: 768px) and (max-width: 1023px)';

/**
 * The phone bottom bar: the first four areas, then « Plus », whose drawer holds the others, the
 * account and the preferences.
 */
export const bottomNavItems = navItems.slice(0, 4);

const repository = 'https://github.com/Y4NN777/Tiseo/blob/main';

/** How to take part, in the public repository: named in every footer. */
export const contributeUrl = `${repository}/CONTRIBUTING.md`;
/** The text of the licence, in the public repository. */
export const licenceUrl = `${repository}/LICENSE`;
