import { useI18n } from '../i18n/I18nProvider';
import { personName, type Person } from './personName';

/**
 * How the author of something is written. An account that is closing or deleted is the same words
 * for everybody, in the interface language, without a handle or a profile to open (ADR-0019).
 */
export function usePerson(person: Person & { deleted?: boolean }): {
  name: string;
  handle: string | null;
  /** The profile page, or null when there is none. */
  href: string | null;
} {
  const { t } = useI18n();
  if (person.deleted) return { name: t('person.deleted'), handle: null, href: null };
  return { ...personName(person), href: `/profils/${person.username}` };
}
