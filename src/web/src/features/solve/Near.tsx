import { Link } from '@astryxdesign/core/Link';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';
import { ContentPill, type ContentKind } from '../../components/ContentPill';
import { useI18n } from '../../i18n/I18nProvider';
import { relatedPath } from '../related';
import { searchGroups, type GroupName } from '../search/hits';
import { looseQuery } from '../search/looseQuery';
import { isSearchable, searchQuery } from '../search/searchQuery';
import type { Question } from './queries';

const PAUSE_MS = 400;
const PER_GROUP = 2;

/** One page to open, said by its kind and its title. */
interface Entry {
  id: string;
  kind: ContentKind;
  /** Replaces the word of the kind when the pill must say more. */
  label?: string;
  title: string;
  href: string;
  lang?: string | undefined;
}

const groupKind: Record<GroupName, ContentKind> = {
  resources: 'resource',
  questions: 'question',
  learn: 'article',
  projects: 'project',
};

function usePaused(value: string): string {
  const [paused, setPaused] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => {
      setPaused(value);
    }, PAUSE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [value]);
  return paused;
}

/** Published content close to a text. Help, never a blocker: a failed search finds nothing. */
function useNear(text: string, exclude: readonly string[], max: number): Entry[] {
  const q = looseQuery(usePaused(text));
  const { data } = useQuery({ ...searchQuery(q), enabled: isSearchable(q) });
  if (!isSearchable(q)) return [];
  return searchGroups
    .flatMap(({ name, path }) =>
      (data?.groups[name]?.items ?? [])
        .filter((hit) => !exclude.includes(hit.id))
        .slice(0, PER_GROUP)
        .map((hit) => ({
          id: hit.id,
          kind: groupKind[name],
          title: hit.title,
          href: path(hit.id),
          lang: hit.lang ?? undefined,
        })),
    )
    .slice(0, Math.max(0, max));
}

/** A card of pages to open, each with its coloured pill. */
function EntryCard({
  title,
  entries,
  empty,
}: {
  title: string;
  entries: readonly Entry[];
  empty?: string;
}) {
  const titleId = useId();
  return (
    <section className="solve-card" aria-labelledby={titleId}>
      <h2 id={titleId}>{title}</h2>
      {entries.length > 0 ? (
        <ul className="solve-entries">
          {entries.map((entry) => (
            <li key={entry.id}>
              <ContentPill kind={entry.kind} {...(entry.label ? { label: entry.label } : {})} />
              <span className="solve-entry-title" lang={entry.lang}>
                <Link href={entry.href} type="inherit" color="inherit">
                  {entry.title}
                </Link>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="solve-note">{empty}</p>
      )}
    </section>
  );
}

const SEE_ALSO = 4;

/** « À voir aussi »: what the question is linked to, then what is close to it. Nothing found, no card. */
export function SeeAlso({ question, exclude }: { question: Question; exclude: readonly string[] }) {
  const { t } = useI18n();
  const linked = question.related.map((link) => ({
    id: link.id,
    kind: link.type === 'series' ? ('article' as const) : link.type,
    ...(link.type === 'series' ? { label: t('solve.kind.series') } : {}),
    title: link.title,
    href: relatedPath(link),
    lang: link.lang,
  }));
  const near = useNear(
    `${question.tags.join(' ')} ${question.title}`,
    [question.id, ...exclude, ...linked.map((entry) => entry.id)],
    SEE_ALSO - linked.length,
  );
  const entries = [...linked, ...near];
  if (entries.length === 0) return null;
  return <EntryCard title={t('solve.near.next')} entries={entries} />;
}

/** « Déjà sur Open Stack », beside the form: what may already solve the problem, while it is written. */
export function AlreadyHere({ text }: { text: string }) {
  const { t } = useI18n();
  return (
    <div aria-live="polite">
      <EntryCard
        title={t('solve.near.writing')}
        entries={useNear(text, [], 3)}
        empty={t('solve.near.empty')}
      />
    </div>
  );
}
