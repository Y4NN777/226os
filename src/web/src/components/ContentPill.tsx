import { useI18n } from '../i18n/I18nProvider';
import {
  BookIcon,
  CheckCircleIcon,
  CompassIcon,
  FlagIcon,
  HammerIcon,
  HelpIcon,
  MessageIcon,
  NetworkIcon,
  UsersIcon,
  type SvgIcon,
} from './icons';

/** Every kind of content that has a pill. */
export const contentKinds = [
  'question',
  'answer',
  'announcement',
  'discussion',
  'need',
  'message',
  'article',
  'resource',
  'project',
  'understand',
  'apply',
  'experiment',
] as const;
/** What an item is: it picks the word and the colour pair of the pill. */
export type ContentKind = (typeof contentKinds)[number];

/** The sign of each kind of content. */
export const contentIcons: Record<ContentKind, SvgIcon> = {
  question: HelpIcon,
  answer: CheckCircleIcon,
  announcement: FlagIcon,
  discussion: MessageIcon,
  need: UsersIcon,
  message: MessageIcon,
  article: BookIcon,
  resource: CompassIcon,
  project: HammerIcon,
  understand: BookIcon,
  apply: HammerIcon,
  experiment: NetworkIcon,
};

/**
 * What an item is, as a coloured pill: the same word, icon and colour on every page. The word
 * carries the meaning. `label` replaces it when the page says more (« Cherche 3 personnes »).
 */
export function ContentPill({ kind, label }: { kind: ContentKind; label?: string }) {
  const { t } = useI18n();
  const Glyph = contentIcons[kind];
  return (
    <span className={`ui-kind ui-kind-${kind}`}>
      <Glyph />
      {label ?? t(`kind.${kind}`)}
    </span>
  );
}
