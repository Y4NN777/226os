/**
 * What looks like a key or a password. The server applies the same pattern and refuses the whole setup, so a change here
 * needs the same change there.
 */
const SECRET =
  /(\bsk-[\w-]{16,}|gh[pousr]_\w{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY|xox[abp]-[\w-]{10,}|(?:api[_-]?key|token|secret|password)["']?\s*[:=]\s*["']?[\w-]{16,})/i;

/** Whether a text seems to hold a key or a password. Says neither which one nor where. */
export function looksSecret(text: string): boolean {
  return SECRET.test(text);
}
