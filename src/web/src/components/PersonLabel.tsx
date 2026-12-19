import { Link } from '@astryxdesign/core/Link';
import { usePerson, type PersonRef } from './usePerson';

/** A person's name, linked to their profile while the account exists. */
export function PersonLabel({ person }: { person: PersonRef }) {
  const { name, href } = usePerson(person);
  return href ? <Link href={href}>{name}</Link> : <span>{name}</span>;
}
