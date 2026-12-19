import type { components } from '../../api/schema';
import { BookIcon, CompassIcon, HammerIcon, HelpIcon, type SvgIcon } from '../../components/icons';
import type { MessageKey } from '../../i18n/messages';

export type GroupName = keyof components['schemas']['SearchResults']['groups'];

/** The groups of a search, in display order, with the page of one hit. */
export const searchGroups: readonly {
  name: GroupName;
  label: MessageKey;
  icon: SvgIcon;
  path: (id: string) => string;
}[] = [
  {
    name: 'resources',
    label: 'search.group.resources',
    icon: CompassIcon,
    path: (id) => `/discover/${id}`,
  },
  {
    name: 'questions',
    label: 'search.group.questions',
    icon: HelpIcon,
    path: (id) => `/questions/${id}`,
  },
  {
    name: 'learn',
    label: 'search.group.learn',
    icon: BookIcon,
    path: (id) => `/apprendre/articles/${id}`,
  },
  {
    name: 'projects',
    label: 'search.group.projects',
    icon: HammerIcon,
    path: (id) => `/build/${id}`,
  },
];
