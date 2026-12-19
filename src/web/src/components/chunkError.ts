/** How Chrome, Firefox, Safari and Vite say that a file of the site is missing. */
const MISSING_FILE =
  /dynamically imported module|module script failed|Unable to preload CSS|ChunkLoadError/i;

/**
 * Whether `error` is a part of the site that did not load: after a deployment, a page opened
 * before it asks for files that are gone. Only a reload brings the new ones.
 */
export function isMissingPart(error: unknown): boolean {
  return error instanceof Error && MISSING_FILE.test(error.message);
}
