/**
 * The cookie choice: the only place that says whether something optional may run.
 *
 * For the rest of the site:
 * - `isAllowed(purpose)`: ask it right before storing or measuring. False until the person says yes.
 * - `getConsent()`: the valid choice, or `null` when there is none (never made, too old, other version).
 * - `hasChosen()`: whether a valid choice exists, yes or no (Djéli's welcome waits for it on a phone).
 * - `subscribeConsent(listener)`: called on each change, here or in another tab; returns the way out.
 * - In a component (useConsent.ts): `useConsent()`, `useConsentDecided()`, and `openConsentDialog()`
 *   for a button. The footer items are ready made: `LegalFooterItems` (features/legal).
 *
 * A purpose stores only under its own prefix in `purposeStorage`: saying no deletes every key that
 * starts with it, so nothing survives a withdrawal.
 */
import { readStorage, writeStorage } from '../../app/storage';

/** Every optional use, in the order the dialog shows them. */
export const purposes = ['audience', 'feed'] as const;
/** A use that needs a yes. */
export type Purpose = (typeof purposes)[number];

/** Where the browser keeps the choice. */
export const CONSENT_KEY = '226os.consent';

/** Raise it when a purpose is added or changes meaning: everyone is then asked again. */
export const CONSENT_VERSION = 1;

/** How long a choice holds before it is asked again. */
const VALID_MONTHS = 6;

/** The localStorage prefix each purpose owns. No audience tool is installed: nothing uses its prefix. */
export const purposeStorage: Record<Purpose, string> = {
  audience: '226os.audience.',
  feed: '226os.feed.',
};

/** A valid choice. `decidedAt` is an ISO date. */
export interface Consent extends Record<Purpose, boolean> {
  version: number;
  decidedAt: string;
}

/** The last raw value read and what it means, so the same value gives the same object. */
let cache: { raw: string | null; consent: Consent | null } = { raw: null, consent: null };
/** The choice of this visit when the browser refuses storage. */
let unsaved: string | null = null;
const listeners = new Set<() => void>();

function parse(raw: string | null): Consent | null {
  if (raw === null) return null;
  try {
    const value = JSON.parse(raw) as Partial<Consent> | null;
    if (value?.version !== CONSENT_VERSION || typeof value.decidedAt !== 'string') return null;
    return {
      version: value.version,
      decidedAt: value.decidedAt,
      audience: value.audience === true,
      feed: value.feed === true,
    };
  } catch {
    return null;
  }
}

function isCurrent({ decidedAt }: Consent): boolean {
  const end = new Date(decidedAt);
  const now = Date.now();
  if (!(end.getTime() <= now)) return false;
  end.setMonth(end.getMonth() + VALID_MONTHS);
  return now < end.getTime();
}

/** The current choice, or null when there is none or it has expired. */
export function getConsent(): Consent | null {
  const raw = unsaved ?? readStorage(CONSENT_KEY);
  if (raw !== cache.raw) cache = { raw, consent: parse(raw) };
  return cache.consent && isCurrent(cache.consent) ? cache.consent : null;
}

/** Whether the question has an answer that still holds. */
export function hasChosen(): boolean {
  return getConsent() !== null;
}

/** Whether this use has a current yes. No answer means no. */
export function isAllowed(purpose: Purpose): boolean {
  return getConsent()?.[purpose] ?? false;
}

function deleteKeys(prefix: string) {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(prefix)) localStorage.removeItem(key);
    }
  } catch {
    // No storage: nothing was kept.
  }
}

/** Deletes what any purpose without a current yes has stored. Called when the site opens too. */
export function forgetRefusedData(): void {
  for (const purpose of purposes) {
    if (!isAllowed(purpose)) deleteKeys(purposeStorage[purpose]);
  }
}

function notify() {
  for (const listener of listeners) listener();
}

/** Records the choice with its date, deletes what is now refused, and tells the subscribers. */
export function saveConsent(choice: Record<Purpose, boolean>): void {
  const consent: Consent = {
    version: CONSENT_VERSION,
    decidedAt: new Date().toISOString(),
    audience: choice.audience,
    feed: choice.feed,
  };
  const raw = JSON.stringify(consent);
  writeStorage(CONSENT_KEY, raw);
  unsaved = readStorage(CONSENT_KEY) === raw ? null : raw;
  forgetRefusedData();
  notify();
}

/** Says no to every optional use. */
export function refuseAll(): void {
  saveConsent({ audience: false, feed: false });
}

/** Says yes to every optional use. */
export function acceptAll(): void {
  saveConsent({ audience: true, feed: true });
}

/** Calls `listener` at each change, in this tab or another one. Returns the way to stop. */
export function subscribeConsent(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    // `null`: the whole storage was cleared.
    if (event.key === CONSENT_KEY || event.key === null) listener();
  };
  listeners.add(listener);
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}
