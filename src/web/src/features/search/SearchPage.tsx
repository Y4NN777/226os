import { Button } from '@astryxdesign/core/Button';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VisuallyHidden } from '@astryxdesign/core/VisuallyHidden';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import type { components } from '../../api/schema';
import { ContentPill, type ContentKind } from '../../components/ContentPill';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { SearchIcon } from '../../components/icons';
import { List, ListRow } from '../../components/List';
import { LoadingState } from '../../components/LoadingState';
import { Section } from '../../components/Section';
import { Thumbnail } from '../../components/Thumbnail';
import { TopicList } from '../../components/TopicTag';
import { useI18n } from '../../i18n/I18nProvider';
import { AskAssistant } from '../assistant/AskAssistant';
import { FilterChips } from '../discover/FilterChips';
import { requestFieldFocus, takeFieldFocus } from './fieldFocus';
import { highlightParts } from './highlight';
import { pageGroups, type GroupName } from './hits';
import { isSearchable, normalizeQuery, searchQuery } from './searchQuery';
import './search.css';

type SearchResults = components['schemas']['SearchResults'];
type SearchHit = components['schemas']['SearchHit'];

function SearchForm({ initial }: { initial: string }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [value, setValue] = useState(initial);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (takeFieldFocus()) form.current?.querySelector('input')?.focus();
  }, []);
  const submit = () => {
    const q = normalizeQuery(value);
    if (q === initial) return;
    // A new search mounts a new form: the cursor follows.
    requestFieldFocus();
    void navigate({ to: '/recherche', search: q ? { q } : {} });
  };
  return (
    <form
      ref={form}
      role="search"
      className="srch-form"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <TextInput
        type="search"
        label={t('search.label')}
        isLabelHidden
        placeholder={t('search.placeholder')}
        value={value}
        onChange={setValue}
        htmlName="q"
        enterKeyHint="search"
        autoComplete="off"
        width="100%"
      />
    </form>
  );
}

/** Subjects to start from; each one opens its own search. */
const topics = ['webhooks', 'mobile-money', 'sms', 'cartographie', 'python'] as const;

/** Nothing to search for yet: a few subjects, and no request. */
function Start() {
  const { t } = useI18n();
  return (
    <TopicList ids={topics} label={t('search.topics')} hrefFor={(id) => `/recherche?q=${id}`} />
  );
}

/**
 * One result as a row: the title with the words of the query marked, an excerpt, and what it is. Its picture is the one
 * of its list: the cover its author chose, or a cloth woven from its title and its tags.
 */
function Hit({
  hit,
  href,
  kind,
  q,
}: {
  hit: SearchHit;
  href: string;
  kind: ContentKind;
  q: string;
}) {
  const { locale } = useI18n();
  const lang = hit.lang && hit.lang !== locale ? hit.lang : undefined;
  return (
    <ListRow
      title={highlightParts(hit.title, q).map((part, index) =>
        part.isMatch ? <mark key={index}>{part.text}</mark> : part.text,
      )}
      href={href}
      lead={<Thumbnail name={hit.title} tags={hit.tags} cover={hit.cover} kind={kind} />}
      lang={lang}
      excerpt={hit.snippet || undefined}
      meta={<ContentPill kind={kind} />}
    />
  );
}

/** A count that stays true: « 5+ » when the server holds more than it sent. */
const countOf = (n: number, hasMore: boolean) => `${String(n)}${hasMore ? '+' : ''}`;

function Results({ q, data }: { q: string; data: SearchResults }) {
  const { t } = useI18n();
  const [kind, setKind] = useState<GroupName | 'all'>('all');
  const groups = pageGroups.flatMap(({ name, label, pill, path }) => {
    const group = data.groups[name];
    return group && group.items.length > 0 ? [{ name, label, pill, path, group }] : [];
  });
  if (groups.length === 0) {
    return (
      <EmptyState
        icon={SearchIcon}
        title={t('search.none.title', { q })}
        description={t('search.none.body')}
        actions={
          <Button
            variant="primary"
            label={t('search.none.action')}
            href={`/solve?title=${encodeURIComponent(q)}`}
          />
        }
      />
    );
  }
  const total = groups.reduce((sum, { group }) => sum + group.items.length, 0);
  return (
    <>
      <AskAssistant question={q} label={t('search.ask', { q })} />
      <FilterChips<GroupName | 'all'>
        label={t('search.filter.label')}
        options={[
          {
            value: 'all',
            label: t('search.filter.all'),
            aside: countOf(
              total,
              groups.some(({ group }) => group.has_more),
            ),
          },
          ...groups.map(({ name, label, group }) => ({
            value: name,
            label: t(label),
            aside: countOf(group.items.length, group.has_more),
          })),
        ]}
        value={kind}
        onChange={setKind}
      />
      {groups
        .filter(({ name }) => kind === 'all' || kind === name)
        .map(({ name, label, pill, path, group }) => (
          <Section key={name} title={t(label)} titleId={`search-group-${name}`}>
            <List label={t(label)}>
              {group.items.map((hit) => (
                <Hit key={hit.id} hit={hit} href={path(hit.id)} kind={pill} q={q} />
              ))}
            </List>
            {group.has_more ? <p className="srch-more">{t('search.more')}</p> : null}
          </Section>
        ))}
    </>
  );
}

function Outcome({ q }: { q: string }) {
  const query = useQuery(searchQuery(q));
  if (query.isPending) return <LoadingState />;
  if (query.isError) {
    return (
      <ErrorState
        error={query.error}
        title="search.error.title"
        onRetry={() => void query.refetch()}
      />
    );
  }
  return <Results q={q} data={query.data} />;
}

/**
 * The site search page: one field, and the query lives in the URL (`q`). A query too short for the API shows the
 * starting subjects instead of being sent. The results come by kind, under a line that asks the assistant the same
 * question; with no result, the way on is to describe the problem.
 */
export function SearchPage() {
  const { t } = useI18n();
  const { q: rawQ } = useSearch({ strict: false });
  const q = normalizeQuery(rawQ ?? '');
  return (
    <div className="ui-page srch-page">
      <VisuallyHidden as="h1">{t('search.title')}</VisuallyHidden>
      <SearchForm key={q} initial={q} />
      {isSearchable(q) ? <Outcome key={`results-${q}`} q={q} /> : <Start />}
    </div>
  );
}
