import type { MessageKey } from '../../i18n/messages';

// Client-side mirrors of the identity service limits, counted in NFKC code points (see `size`).
// They only save a round trip: the server stays the authority.
/** Shortest accepted new password. */
export const PASSWORD_MIN = 12;
/** Longest accepted password. */
export const PASSWORD_MAX = 128;
/** Shortest accepted emailed token (verification or reset). */
export const TOKEN_MIN = 16;
/** Longest accepted emailed token. */
export const TOKEN_MAX = 256;
/** Username: 3 to 30 characters, lowercase letters, digits, `_` and `-`, starting with a letter or digit. */
export const USERNAME_RE = /^[a-z0-9][a-z0-9_-]{2,29}$/;
/** Deliberately loose (something@domain.tld): the server and the verification mail decide. */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** A message key for the first problem found, or undefined when the value is acceptable. */
export type Check = MessageKey | undefined;

/** Length in code points of the NFKC form, as the server counts it. */
const size = (value: string) => Array.from(value.normalize('NFKC')).length;

/** Trims, then requires something that looks like an address. */
export function checkEmail(value: string): Check {
  const email = value.trim();
  if (!email) return 'identity.err.email.required';
  return EMAIL_RE.test(email) ? undefined : 'identity.err.email.format';
}

/** For sign-in: only presence is checked, so an old short password can still be typed. */
export function checkPasswordPresent(value: string): Check {
  return value ? undefined : 'identity.err.password.required';
}

/** For sign-up and reset: length bounds only, no composition rules. */
export function checkNewPassword(value: string): Check {
  if (!value) return 'identity.err.password.required';
  if (size(value) < PASSWORD_MIN) return 'identity.err.password.tooShort';
  return size(value) > PASSWORD_MAX ? 'identity.err.password.tooLong' : undefined;
}

/** Trims, then checks the length of a pasted emailed code. */
export function checkToken(value: string): Check {
  const token = value.trim();
  if (!token) return 'identity.err.code.required';
  return size(token) < TOKEN_MIN || size(token) > TOKEN_MAX
    ? 'identity.err.code.length'
    : undefined;
}

/** Drives the live length hint next to a new-password field. */
export function isPasswordLongEnough(value: string): boolean {
  return size(value) >= PASSWORD_MIN;
}

/** TextInput `status` prop for a message, or nothing. */
export function errorStatus(message: string | undefined) {
  return message ? { status: { type: 'error' as const, message } } : {};
}
