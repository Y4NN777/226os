import type { components, paths } from '../../api/schema';
import { needCodes } from './needs';
import type { DiscoverSearch } from './routeSearch';

/**
 * UN M49 "Western Africa", restricted to the countries in our table.
 * The owner may adjust this list; the choice « Afrique de l’Ouest » of the country menu reads nothing else.
 */
export const WEST_AFRICA = [
  'BJ',
  'BF',
  'CV',
  'CI',
  'GM',
  'GH',
  'GN',
  'GW',
  'LR',
  'ML',
  'MR',
  'NE',
  'NG',
  'SN',
  'SL',
  'TG',
] as const;

type ListQuery = NonNullable<paths['/resources']['get']['parameters']['query']>;

/**
 * The categories to ask for, one request each since the API filters on one at a time; `undefined` means no category
 * filter, so a single request.
 */
export function categoriesOf(search: DiscoverSearch): readonly (string | undefined)[] {
  if (search.category) return [search.category];
  return search.need ? needCodes[search.need] : [undefined];
}

/**
 * Server-side filters. Nothing chosen means every country, so nobody is left out. With
 * `region=west`, the 16 codes go to the API as one comma-separated `country` (a union).
 */
export function listQuery(
  search: DiscoverSearch,
  category: string | undefined = search.category,
): ListQuery {
  const query: ListQuery = { limit: 50 };
  if (search.q) query.q = search.q;
  if (search.type) query.type = search.type;
  if (category) query.category = category;
  if (search.sort) query.sort = search.sort;
  if (search.country) query.country = [search.country];
  else if (search.region === 'west') query.country = [...WEST_AFRICA];
  return query;
}

/** A catalogue entry, as the API returns it. */
export type Resource = components['schemas']['Resource'];
