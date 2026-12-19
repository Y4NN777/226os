import type { components } from '../../api/schema';
import { countryName as sharedCountryName } from '../../components/CountryCode';
import type { StatusKind } from '../../components/StatusBadge';
import type { Locale } from '../../i18n/messages';
import type { MessageKey } from '../../i18n/messages';

/** How far the facts of an entry, or one of its sources, were checked. */
export type VerificationStatus = components['schemas']['VerificationStatus'];

/** The shared state pill for each verification status. */
export const statusKind = {
  verified: 'verified',
  claimed: 'claimed',
  unverified: 'unverified',
  stale: 'stale',
  disputed: 'disputed',
} as const satisfies Record<VerificationStatus, StatusKind>;

/** The message key naming each verification status. */
export const statusKey = {
  verified: 'discover.status.verified',
  claimed: 'discover.status.claimed',
  unverified: 'discover.status.unverified',
  stale: 'discover.status.stale',
  disputed: 'discover.status.disputed',
} as const satisfies Record<VerificationStatus, MessageKey>;

/** The message key naming each resource type. */
export const typeKey = {
  api: 'discover.type.api',
  sdk: 'discover.type.sdk',
  tool: 'discover.type.tool',
} as const satisfies Record<components['schemas']['ResourceType'], MessageKey>;

/** A date is only meaningful as "verified on" when the status says someone checked it. */
export function showsVerifiedDate(status: VerificationStatus): boolean {
  return status !== 'claimed' && status !== 'unverified';
}

/** Formats an ISO timestamp as a medium date in UTC, so the day never shifts with the visitor's time zone. */
export function formatDate(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(iso),
  );
}

/** Localized region name (the shared CountryCode's); kept here for the pages that import it. */
export function countryName(code: string, locale: Locale): string {
  return sharedCountryName(code, locale);
}

/** The language's name in the UI locale, or the code itself when the code is not a valid language tag. */
export function languageName(code: string, locale: Locale): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** The kind of a resource source: official documentation, changelog, pricing, community, other or a provider claim. */
export type SourceKind = components['schemas']['ResourceSource']['kind'];

/** The message key naming each source kind. */
export const kindKey = {
  official_docs: 'discover.kind.official_docs',
  changelog: 'discover.kind.changelog',
  pricing: 'discover.kind.pricing',
  community: 'discover.kind.community',
  other: 'discover.kind.other',
  claim: 'discover.kind.claim',
} as const satisfies Record<SourceKind, MessageKey>;

/** A provider claim is evidence of what the provider says, never proof: it cannot show as verified. */
export function sourceStatus(source: components['schemas']['ResourceSource']): VerificationStatus {
  return source.kind === 'claim' && source.status === 'verified' ? 'claimed' : source.status;
}

/** The host of a source URL, shown instead of the full link; falls back to the raw text when it does not parse. */
export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
