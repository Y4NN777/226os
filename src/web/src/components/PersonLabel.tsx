import { Link } from '@astryxdesign/core/Link';
import type { Person } from './personName';
import { usePerson } from './usePerson';

/** A person's name, linked to their profile while the account exists. */
export function PersonLabel({ person }: { person: Person & { deleted?: boolean } }) {
  const { name, href } = usePerson(person);
  return href ? <Link href={href}>{name}</Link> : <span>{name}</span>;
}
