import { fold } from '../../components/TagField';

/** A piece of a text, and whether it answers the query. */
export interface TextPart {
  text: string;
  isMatch: boolean;
}

/**
 * Cuts a text into pieces, the words that start with a word of the query apart from the rest. Case and accents do not
 * count. The pieces put back together are the text itself, so the caller never has to handle markup.
 */
export function highlightParts(text: string, query: string): TextPart[] {
  const wanted = (query.match(/[\p{L}\p{N}]+/gu) ?? []).map(fold).filter((word) => word.length > 1);
  // The capturing group keeps the words in the result, between what separates them.
  return text
    .split(/([\p{L}\p{N}]+)/u)
    .filter((piece) => piece !== '')
    .map((piece) => ({
      text: piece,
      isMatch: wanted.some((word) => fold(piece).startsWith(word)),
    }));
}
