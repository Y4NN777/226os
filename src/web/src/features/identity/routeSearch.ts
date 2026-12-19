import { isSafeInternalPath } from '../../components/safePath';

/** Validated search params of the sign-in route. */
export interface SignInSearch {
  /** Same-origin path to return to after sign-in. */
  next?: string;
}

/** Only a same-origin path is kept, so `next` can never become an open redirect. */
export function safeNext(value: unknown): string | undefined {
  return typeof value === 'string' && isSafeInternalPath(value) ? value : undefined;
}

/** Route `validateSearch`: drops an unsafe `next` instead of failing the navigation. */
export function validateSignInSearch(raw: Record<string, unknown>): SignInSearch {
  const next = safeNext(raw.next);
  return next ? { next } : {};
}
