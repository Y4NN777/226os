/** The longest address the contract accepts, in characters. */
const PORTFOLIO_MAX = 300;

/**
 * A portfolio as a link, or null. Only a parsed `https:` address becomes one, whatever the API
 * returned, so a `javascript:` value is never clickable. The host is what people read.
 */
export function portfolioLink(
  url: string | null | undefined,
): { href: string; host: string } | null {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  return { href: parsed.href, host: parsed.host.replace(/^www\./, '') };
}

/**
 * The first problem with an address the member typed. It mirrors the server, which stays the
 * authority: lower-case `https://`, a domain name in plain letters, no account and no space.
 */
export function portfolioProblem(
  value: string,
): 'profile.err.portfolio' | 'profile.err.portfolio.tooLong' | undefined {
  if (Array.from(value).length > PORTFOLIO_MAX) return 'profile.err.portfolio.tooLong';
  const isPlain = /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([/?#]\S*)?$/i.test(value);
  return isPlain && value.startsWith('https://') && portfolioLink(value)
    ? undefined
    : 'profile.err.portfolio';
}
