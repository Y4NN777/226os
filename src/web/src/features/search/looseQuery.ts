import { fold } from '../../components/TagField';
import { normalizeQuery } from './searchQuery';

const STOP_WORDS = new Set(
  (
    'alors apres aussi avant avec avoir cela cette comment dans deux donc elle elles entre etre faire faut ' +
    'leur mais meme mes mon nous par pas peut plus pour pourquoi quand que quel quelle quels qui quoi sans ' +
    'ses son sont sur tous tout toute une vers vos votre vous est les des aux ' +
    'about after and are before can does for from have how into not that the their then this what when ' +
    'where which why will with you your'
  ).split(' '),
);
const MAX_WORDS = 6;

/**
 * A sentence as a search that matches any of its words (websearch `or`), since plain terms must all
 * match. Empty when no word carries meaning.
 */
export function looseQuery(text: string): string {
  const words = fold(text)
    .split(/[^a-z0-9.+#-]+/)
    .map((word) => word.replace(/^[^a-z0-9]+|[^a-z0-9+#]+$/g, ''))
    .filter((word) => word.length > 2 && !STOP_WORDS.has(word));
  return normalizeQuery([...new Set(words)].slice(0, MAX_WORDS).join(' or ')).replace(
    /\s+or?$/,
    '',
  );
}
