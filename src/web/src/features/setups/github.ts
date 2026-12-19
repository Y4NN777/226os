/** A public repository of github.com, or one folder of it: the only link the API accepts. */
const GITHUB_URL =
  /^https:\/\/github\.com\/([a-z0-9][a-z0-9-]{0,38}\/[\w.-]{1,100})(\/tree(\/[\w.-]+)+)?$/i;
const MAX_LENGTH = 500;

/** The address without its last slash, as it is sent and shown. */
export function cleanGithubUrl(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

/** The repository of an address, as « owner/name », and the address to clone; null when it is not a GitHub link. */
export function repositoryOf(url: string): { name: string; cloneUrl: string } | null {
  const address = cleanGithubUrl(url);
  const isSafe = address.length <= MAX_LENGTH && !/\/\.{1,2}(\/|$)/.test(address);
  const name = isSafe ? GITHUB_URL.exec(address)?.[1]?.replace(/\.git$/, '') : undefined;
  return name && !name.endsWith('/') ? { name, cloneUrl: `https://github.com/${name}` } : null;
}
