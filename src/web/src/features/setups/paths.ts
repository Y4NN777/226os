/** The longest path the server accepts, in characters. */
const MAX_LENGTH = 240;

/**
 * A relative path the server accepts: no drive letter, no empty, « . » or « .. » part, no control character, and none
 * that reorders the text (bidirectional controls), which can make a name read as another.
 */
export function isSafePath(path: string): boolean {
  return (
    Array.from(path).length <= MAX_LENGTH &&
    !/^[a-z]:/i.test(path) &&
    !/[\p{Cc}\\\uFFFD\u202A-\u202E\u2066-\u2069]/u.test(path) &&
    path.split('/').every((part) => part !== '' && part !== '.' && part !== '..')
  );
}
