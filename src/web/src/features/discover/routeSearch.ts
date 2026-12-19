import type { components } from '../../api/schema';
import { isNeed, type Need } from './needs';

type ResourceType = components['schemas']['ResourceType'];

/** Discover filters kept in the URL (shareable, back-button friendly). No personal data. */
export interface DiscoverSearch {
  q?: string;
  /** Omitted means the West Africa default; 'all' is "Toute l'Afrique". */
  region?: 'west';
  country?: string;
  /** One category of the API, from a link; a chip sets `need` instead. */
  category?: string;
  /** The pressed chip: a group of categories. Ignored when a category is named. */
  need?: Need;
  type?: ResourceType;
  /** Absent means « name », the default order. */
  sort?: 'verified';
}

/**
 * Normalises the raw URL query into `DiscoverSearch`. Invalid values are dropped, never rejected, so a hand-edited
 * URL still loads. `q` is cut to 100 characters, `region` keeps only "west", `country` must be two capital letters,
 * `category` a slug of at most 64 characters, `need` a known chip when no category is named, `type` one of api, sdk or tool, and `sort` only the non-default order.
 */
export function validateDiscoverSearch(raw: Record<string, unknown>): DiscoverSearch {
  const out: DiscoverSearch = {};
  if (typeof raw.q === 'string' && raw.q.trim()) out.q = raw.q.slice(0, 100);
  if (raw.region === 'west') out.region = 'west';
  if (typeof raw.country === 'string' && /^[A-Z]{2}$/.test(raw.country)) out.country = raw.country;
  if (typeof raw.category === 'string' && /^[a-z0-9-]{1,64}$/.test(raw.category)) {
    out.category = raw.category;
  }
  if (isNeed(raw.need) && out.category === undefined) out.need = raw.need;
  if (raw.type === 'api' || raw.type === 'sdk' || raw.type === 'tool') out.type = raw.type;
  if (raw.sort === 'verified') out.sort = 'verified';
  return out;
}
