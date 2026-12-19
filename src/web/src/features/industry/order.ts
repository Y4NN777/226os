import type { IndustryLink, IndustryTheme } from './queries';

/** How often a person opened each theme. Where it comes from, and whether it may exist, is the caller's affair. */
export type Taste = Partial<Record<IndustryTheme, number>>;

/**
 * The links with the themes a person opens most first; inside a theme of equal weight, the order given stays. Pure: it
 * stores nothing and sends nothing. The caller reads the taste only with the person's consent.
 */
export function orderByTaste(links: readonly IndustryLink[], taste: Taste): IndustryLink[] {
  return [...links].sort((a, b) => (taste[b.theme] ?? 0) - (taste[a.theme] ?? 0));
}
