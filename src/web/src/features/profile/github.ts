// Looser than the contract's `github` pattern (^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$):
// it also lets a login start or end with a hyphen. It only gates whether a link is drawn, and
// the URL is percent-encoded, so a value the server never stores cannot break out of the path.
const GITHUB_LOGIN = /^[A-Za-z0-9-]{1,39}$/;

/** The GitHub profile URL for a valid login, or null so callers render no link. */
export function githubProfileUrl(login: string): string | null {
  return GITHUB_LOGIN.test(login) ? `https://github.com/${encodeURIComponent(login)}` : null;
}
