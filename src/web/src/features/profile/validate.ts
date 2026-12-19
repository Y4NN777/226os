import type { components } from '../../api/schema';
import type { MessageKey } from '../../i18n/messages';

type Intent = components['schemas']['Intent'];
type ProfileUpdate = components['schemas']['ProfileUpdate'];

/** Profile intents, in display order; mirrors the contract's `Intent` enum. */
export const intents = [
  'ask',
  'help',
  'integrate',
  'contribute',
  'learn',
] as const satisfies readonly Intent[];

/** Narrows a form value to a contract intent. */
export function isIntent(value: string): value is Intent {
  return (intents as readonly string[]).includes(value);
}

/** The fields of a profile that have their own row in the settings; GitHub and the portfolio are links. */
export const profileItems = ['bio', 'country', 'languages', 'skills', 'intent'] as const;
/** A field edited in its own row. */
export type ProfileItem = (typeof profileItems)[number];

// Client-side mirrors of the server's profile limits (identity service profile.go): a failure
// here only saves a round trip, the server stays the authority and answers 422 on its own.
const TAG_RE = /^[a-z0-9][a-z0-9.+#-]{0,31}$/;
const COUNTRY_RE = /^[A-Z]{2}$/;
const LANGUAGE_RE = /^[a-z]{2,3}$/;
const GITHUB_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const BIO_MAX = 500;
/** At most this many languages per profile (server limit). */
export const MAX_LANGUAGES = 10;
/** At most this many skills per profile (server limit). */
export const MAX_SKILLS = 30;

/** "Go, react" becomes ["go", "react"]: lowercase, trimmed, no duplicates. */
export function parseList(value: string): string[] {
  return [
    ...new Set(
      value
        .split(',')
        .map((part) => part.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
}

/** How one field is validated and turned into a partial profile update. */
interface Rule {
  check: (value: string) => MessageKey | undefined;
  body: (value: string) => ProfileUpdate;
}

const rules: Record<Exclude<ProfileItem, 'intent'>, Rule> = {
  country: {
    check: (value) =>
      COUNTRY_RE.test(value.trim().toUpperCase()) ? undefined : 'profile.err.country',
    body: (value) => ({ country: value.trim().toUpperCase() }),
  },
  languages: {
    check: (value) => {
      const codes = parseList(value);
      const ok =
        codes.length >= 1 &&
        codes.length <= MAX_LANGUAGES &&
        codes.every((c) => LANGUAGE_RE.test(c));
      return ok ? undefined : 'profile.err.languages';
    },
    body: (value) => ({ languages: parseList(value) }),
  },
  skills: {
    check: (value) => {
      const tags = parseList(value);
      const ok =
        tags.length >= 1 && tags.length <= MAX_SKILLS && tags.every((tag) => TAG_RE.test(tag));
      return ok ? undefined : 'profile.err.skills';
    },
    body: (value) => ({ skills: parseList(value) }),
  },
  bio: {
    check: (value) => {
      const size = Array.from(value.trim()).length;
      return size >= 1 && size <= BIO_MAX ? undefined : 'profile.err.bio';
    },
    body: (value) => ({ bio: value.trim() }),
  },
};

/** Returns the message key of the first problem with `value` for `item`, or undefined when valid. */
export function checkItem(item: ProfileItem, value: string): MessageKey | undefined {
  if (item === 'intent') return isIntent(value) ? undefined : 'profile.err.intent';
  return rules[item].check(value);
}

/** Builds the partial profile update for `item`; call after `checkItem` returned undefined. */
export function bodyOf(item: ProfileItem, value: string): ProfileUpdate {
  if (item === 'intent') return { intent: isIntent(value) ? value : null };
  return rules[item].body(value);
}

/** The update that empties `item`. */
export function emptyOf(item: ProfileItem): ProfileUpdate {
  return { [item]: item === 'languages' || item === 'skills' ? [] : null };
}

/** The first problem with a GitHub login, or undefined. */
export function checkGithub(value: string): MessageKey | undefined {
  return GITHUB_RE.test(value) ? undefined : 'profile.err.github';
}
