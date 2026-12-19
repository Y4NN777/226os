import { professions, sourceLangs, type Profession, type SourceLang } from './sources';

/** Where the list of sources lives; `sourcesHref` adds the filters. */
export const SOURCES_PATH = '/apprendre/ou-s-informer';

/** The filters kept in the address, so a choice can be shared and the back button works. */
export interface SourcesSearch {
  metier?: Profession;
  langue?: SourceLang;
}

/** Keeps the known values; anything else in the address is dropped. */
export function validateSourcesSearch(raw: Record<string, unknown>): SourcesSearch {
  const metier = professions.find((known) => known === raw.metier);
  const langue = sourceLangs.find((known) => known === raw.langue);
  return { ...(metier ? { metier } : {}), ...(langue ? { langue } : {}) };
}

/** The address of the page with these filters. */
export function sourcesHref(search: SourcesSearch): string {
  const query = new URLSearchParams({ ...search }).toString();
  return query ? `${SOURCES_PATH}?${query}` : SOURCES_PATH;
}
