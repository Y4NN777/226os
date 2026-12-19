import type { components } from '../../api/schema';
import type { ContentKind } from '../../components/ContentPill';
import { BookIcon, CompassIcon, HammerIcon, HelpIcon, type SvgIcon } from '../../components/icons';
import type { MessageKey } from '../../i18n/messages';

/** A group of results of the site search. */
export type GroupName = keyof components['schemas']['SearchResults']['groups'];

/** The groups of a search with the page of one hit, in the order used beside a question: the catalogue first. */
export const searchGroups: readonly {
  name: GroupName;
  label: MessageKey;
  /** One entry of the group. */
  kind: MessageKey;
  icon: SvgIcon;
  pill: ContentKind;
  path: (id: string) => string;
}[] = [
  {
    name: 'resources',
    label: 'search.group.resources',
    kind: 'solve.kind.resource',
    icon: CompassIcon,
    pill: 'resource',
    path: (id) => `/discover/${id}`,
  },
  {
    name: 'questions',
    label: 'search.group.questions',
    kind: 'solve.kind.question',
    icon: HelpIcon,
    pill: 'question',
    path: (id) => `/questions/${id}`,
  },
  {
    name: 'learn',
    label: 'search.group.learn',
    kind: 'solve.kind.article',
    icon: BookIcon,
    pill: 'article',
    path: (id) => `/apprendre/articles/${id}`,
  },
  {
    name: 'projects',
    label: 'search.group.projects',
    kind: 'solve.kind.project',
    icon: HammerIcon,
    pill: 'project',
    path: (id) => `/build/${id}`,
  },
];

const pageOrder: readonly GroupName[] = ['questions', 'learn', 'resources', 'projects'];

/** The same groups as the search itself shows them: people's questions first. */
export const pageGroups = [...searchGroups].sort(
  (a, b) => pageOrder.indexOf(a.name) - pageOrder.indexOf(b.name),
);
