import type { IndustryTheme } from './queries';

/** The themes of the contract, in display order. */
export const industryThemes = [
  'africa',
  'ai',
  'data',
  'web',
  'mobile',
  'embedded',
  'blockchain',
  'security',
  'infrastructure',
  'open-source',
  'tools',
] as const satisfies readonly IndustryTheme[];

/** The theme kept in the address, so a choice can be shared and the back button works. */
export interface IndustrySearch {
  theme?: IndustryTheme;
  /** Opens the form that shares a reading. */
  partager?: 'oui';
}

/** Keeps a known theme and the open form; anything else in the address is dropped. */
export function validateIndustrySearch(raw: Record<string, unknown>): IndustrySearch {
  const theme = industryThemes.find((known) => known === raw.theme);
  return { ...(theme ? { theme } : {}), ...(raw.partager === 'oui' ? { partager: 'oui' } : {}) };
}
