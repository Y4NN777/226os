import { useI18n } from '../i18n/I18nProvider';
import type { MessageKey } from '../i18n/messages';
import { personName, type Person } from './personName';

/**
 * The author, member or owner of the contract; `deleted` once the account is closing or gone, `private` for the owner of a
 * project whose profile the reader may not open.
 */
export type PersonRef = Person & { deleted?: boolean; private?: boolean };

/** A person as every page writes them. */
export interface WrittenPerson {
  name: string;
  /** `@username`, or null when the name already is the username. */
  handle: string | null;
  /** The profile page, or null when there is none. */
  href: string | null;
}

/**
 * The one rule of the site for writing a person. An account that is closing or deleted is the same
 * words for everybody, in the interface language, without a handle or a profile to open (ADR-0019); so is a hidden owner.
 * For a list; a component that shows one person uses `usePerson`.
 */
export function writePerson(person: PersonRef, t: (key: MessageKey) => string): WrittenPerson {
  if (person.deleted) return { name: t('person.deleted'), handle: null, href: null };
  if (person.private) return { name: t('person.private'), handle: null, href: null };
  return { ...personName(person), href: `/profils/${person.username}` };
}

/** `writePerson` in the interface language. */
export function usePerson(person: PersonRef): WrittenPerson {
  const { t } = useI18n();
  return writePerson(person, t);
}
