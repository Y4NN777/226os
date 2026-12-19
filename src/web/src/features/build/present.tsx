import { Link } from '@astryxdesign/core/Link';
import { useI18n } from '../../i18n/I18nProvider';
import type { Locale, MessageKey } from '../../i18n/messages';
import type { Need, Project } from './queries';

/** The message key for the open-needs count: none, one or many. */
export function needsLabelKey(count: number) {
  if (count === 0) return 'build.needs.none' as const;
  return count === 1 ? ('build.needs.one' as const) : ('build.needs.many' as const);
}

const stageKeys = {
  idea: 'build.stage.idea',
  prototype: 'build.stage.prototype',
  active: 'build.stage.active',
  maintained: 'build.stage.maintained',
} as const satisfies Record<Project['stage'], MessageKey>;

/** The message key naming a project stage. */
export function stageKey(stage: Project['stage']) {
  return stageKeys[stage];
}

const levelKeys = {
  beginner: 'project.need.level.beginner',
  intermediate: 'project.need.level.intermediate',
  advanced: 'project.need.level.advanced',
} as const satisfies Record<NonNullable<Need['level']>, MessageKey>;

const timeKeys = {
  lt2: 'project.need.time.lt2',
  '2to5': 'project.need.time.2to5',
} as const satisfies Record<NonNullable<Need['time_commitment']>, MessageKey>;

/** The message key naming the level of a need. */
export function levelKey(level: NonNullable<Need['level']>) {
  return levelKeys[level];
}

/** The message key naming the time a need asks for. */
export function timeKey(time: NonNullable<Need['time_commitment']>) {
  return timeKeys[time];
}

/** The username the API gives for an account that is closing or deleted (ADR-0019): it has no profile. */
const DELETED_USERNAME = 'deleted-account';

/** The name to show for a person: a deleted member is named as such, in the language of the interface. */
export function personName(
  person: Pick<Project['owner'], 'username' | 'display_name'>,
  t: (key: MessageKey) => string,
): string {
  return person.username === DELETED_USERNAME ? t('project.person.deleted') : person.display_name;
}

/**
 * Person link to the public profile; the profile itself decides what the caller may see. A deleted member is named
 * as such, without a link.
 */
export function PersonLink({ username, name }: { username: string; name: string }) {
  const { t } = useI18n();
  if (username === DELETED_USERNAME) return <span>{t('project.person.deleted')}</span>;
  return <Link href={`/profils/${username}`}>{name}</Link>;
}

/** Formats an ISO timestamp as a medium date in UTC, so the day never shifts with the visitor's time zone. */
export function formatDate(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(iso),
  );
}

/** A date as a `<time>` element, written in the UI language. */
export function DateText({ iso }: { iso: string }) {
  const { locale } = useI18n();
  return <time dateTime={iso}>{formatDate(iso, locale)}</time>;
}
