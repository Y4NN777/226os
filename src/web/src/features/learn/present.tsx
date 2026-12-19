import { Avatar } from '../../components/Avatar';
import { ContentPill, type ContentKind } from '../../components/ContentPill';
import { PersonLabel } from '../../components/PersonLabel';
import { usePerson } from '../../components/usePerson';
import type { components } from '../../api/schema';

type Author = components['schemas']['AuthorRef'];

/**
 * What an article is for, from its type in the contract. A type this page does not know yet
 * (`experiment`, to come) is « Expérimenter ».
 */
export function angleOf(type: string): ContentKind & ('understand' | 'apply' | 'experiment') {
  if (type === 'article') return 'understand';
  return type === 'tutorial' ? 'apply' : 'experiment';
}

/** The angle of an article as its coloured pill. */
export function AnglePill({ type }: { type: string }) {
  return <ContentPill kind={angleOf(type)} />;
}

/** Who wrote a page: initials, then the name that leads to the profile. */
export function AuthorLine({ author }: { author: Author }) {
  const { name } = usePerson(author);
  return (
    <span className="learn-author">
      <Avatar name={name} size="xs" />
      <PersonLabel person={author} />
    </span>
  );
}

/** The name alone, for a row that is already one link. */
export function AuthorName({ author }: { author: Author }) {
  return <span>{usePerson(author).name}</span>;
}

/** French puts 0 and 1 in the singular (« 0 article »), English only 1. */
export function isSingular(n: number, locale: string): boolean {
  return locale === 'fr' ? n <= 1 : n === 1;
}

/** "25 min", "1 h", "3 h 05": the same format in both languages. */
export function formatMinutes(total: number): string {
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours === 0) return `${String(total)} min`;
  return minutes === 0
    ? `${String(hours)} h`
    : `${String(hours)} h ${String(minutes).padStart(2, '0')}`;
}
