/** What every author, member and owner of the contract carries. */
export interface Person {
  display_name: string;
  username: string;
}

/** The same person by pseudonym only, for the pages anybody reads before choosing to come in. */
export function byPseudonym<T extends Person>(person: T): T {
  return { ...person, display_name: person.username };
}

/**
 * How a person is written: the name they chose, then `@username`. Someone known by a pseudonym
 * only has the same value in both, so `handle` is null and it is never shown twice.
 */
export function personName({ display_name, username }: Person): {
  name: string;
  handle: string | null;
} {
  const name = display_name.trim().replace(/^@/, '') || username;
  const isPseudonym = name.toLowerCase() === username.toLowerCase();
  return { name, handle: isPseudonym ? null : `@${username}` };
}
