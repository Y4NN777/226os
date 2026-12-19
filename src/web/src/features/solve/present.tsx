import { Avatar } from '../../components/Avatar';
import { CheckCircleIcon, MessageIcon } from '../../components/icons';
import { PersonLabel } from '../../components/PersonLabel';
import { usePerson } from '../../components/usePerson';
import { useI18n } from '../../i18n/I18nProvider';
import type { Question } from './queries';

type Author = Question['author'];

/** "1 réponse", "2 réponses", "Sans réponse" (French counts 0 and 1 as singular; Intl knows the rule). */
export function useAnswerCount() {
  const { t, locale } = useI18n();
  const rules = new Intl.PluralRules(locale);
  return (n: number) => {
    if (n === 0) return t('solve.pill.open');
    return rules.select(n) === 'one'
      ? t('solve.answers.one', { n })
      : t('solve.answers.many', { n });
  };
}

/** Where a question stands, as a word with its icon: solved, or how many answers it has. */
export function QuestionState({ question }: { question: Question }) {
  const { t } = useI18n();
  const answerCount = useAnswerCount();
  return question.state === 'resolved' ? (
    <span className="solve-state is-solved">
      <CheckCircleIcon />
      {t('solve.pill.resolved')}
    </span>
  ) : (
    <span className="solve-state">
      <MessageIcon />
      {answerCount(question.answer_count)}
    </span>
  );
}

/** Initials (no remote image), then the name that leads to the profile. */
export function Person({ author }: { author: Author }) {
  const { name } = usePerson(author);
  return (
    <span className="solve-person">
      <Avatar name={name} size="xs" />
      <PersonLabel person={author} />
    </span>
  );
}

/** "10 nov. 2026" / "10 Nov 2026", in UTC so the day never shifts with the visitor's zone. */
export function DateText({ iso }: { iso: string }) {
  const { locale } = useI18n();
  const label = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(iso));
  return <time dateTime={iso}>{label}</time>;
}

/**
 * A one-paragraph plain-text preview of a Markdown body: code blocks dropped, links reduced to
 * their text, emphasis and heading marks removed. Rendered as text, never as HTML.
 */
export function excerptOf(markdown: string, max = 240): string {
  const text = markdown
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, '')
    .replace(/[`*_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}
