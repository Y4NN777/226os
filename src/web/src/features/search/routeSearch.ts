/** The search page's URL search: the text only. */
export interface SearchSearch {
  q?: string;
}

/** Keeps `q` only when it is a non-blank string, cut to 100 UTF-16 units; everything else in the URL is dropped. */
export function validateSearchSearch(raw: Record<string, unknown>): SearchSearch {
  return typeof raw.q === 'string' && raw.q.trim() ? { q: raw.q.slice(0, 100) } : {};
}
