/** Connect filters kept in the URL (shareable, back-button friendly). Mirrors the listProfiles query. */
export interface ConnectSearch {
  country?: string;
  language?: string;
  skill?: string;
  /** members or github; absent means both (the API default `all`). */
  source?: 'members' | 'github';
}

// Same shapes as the profile fields, so a filter the API would reject never reaches it.
const COUNTRY_RE = /^[A-Z]{2}$/;
const LANGUAGE_RE = /^[a-z]{2,3}$/;
const SKILL_RE = /^[a-z0-9][a-z0-9.+#-]{0,31}$/;

/** Keeps only values the API would accept; anything else is dropped. */
export function validateConnectSearch(raw: Record<string, unknown>): ConnectSearch {
  const out: ConnectSearch = {};
  if (typeof raw.country === 'string' && COUNTRY_RE.test(raw.country)) out.country = raw.country;
  if (typeof raw.language === 'string' && LANGUAGE_RE.test(raw.language)) {
    out.language = raw.language;
  }
  if (typeof raw.skill === 'string' && SKILL_RE.test(raw.skill)) out.skill = raw.skill;
  if (raw.source === 'members' || raw.source === 'github') out.source = raw.source;
  return out;
}
