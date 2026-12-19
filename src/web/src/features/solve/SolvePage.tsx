import { Button } from '@astryxdesign/core/Button';
import { Icon } from '@astryxdesign/core/Icon';
import { Selector } from '@astryxdesign/core/Selector';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VisuallyHidden } from '@astryxdesign/core/VisuallyHidden';
import { useLocation, useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useSession } from '../../app/session';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { FilterChips } from '../../components/FilterChips';
import { ResultList } from '../../components/ResultList';
import { LoadingState } from '../../components/LoadingState';
import { Trail } from '../../components/Trail';
import { useListView } from '../../components/useListView';
import { ViewToggle } from '../../components/ViewToggle';
import { useI18n } from '../../i18n/I18nProvider';
import { AskAssistant } from '../assistant/AskAssistant';
import { useIdempotencyKey } from './idempotency';
import { AlreadyHere } from './Near';
import { QuestionForm, type LinkDraft, type QuestionDraft } from './QuestionForm';
import { QuestionRow } from './QuestionRow';
import { useCreateQuestion, useQuestionList } from './queries';
import { parseLink, questionStates, validateSolveSearch, type SolveSearch } from './routeSearch';
import { signInHref } from './signIn';
import './solve.css';

/** The subjects offered as chips, by the tag they filter on. Any other tag is typed behind « Filtrer ». */
const subjects = [
  'ia',
  'data',
  'blockchain',
  'embarque',
  'mobile',
  'securite',
  'infra',
  'paiements',
] as const;
const sorts = ['new', 'votes', 'unanswered'] as const;
const ALL = 'all';
/** No chip has this value: no chip is pressed. */
const OTHER = 'other';

/** The search without the keys whose value is undefined: an absent filter is not in the address. */
function withFilters(
  search: SolveSearch,
  patch: { [K in keyof SolveSearch]?: SolveSearch[K] | undefined },
): SolveSearch {
  return Object.fromEntries(
    Object.entries({ ...search, ...patch }).filter(([, value]) => value !== undefined),
  );
}

/** The other filters, behind « Filtrer »: words, tag, state and order. */
function MoreFilters({ id, hidden, search }: { id: string; hidden: boolean; search: SolveSearch }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [q, setQ] = useState(search.q ?? '');
  const [tag, setTag] = useState(search.tag ?? '');
  const typed = {
    q: q.trim() || undefined,
    tag: tag.trim().toLowerCase() || undefined,
  };
  const go = (patch: Parameters<typeof withFilters>[1]) =>
    void navigate({ to: '/solve', search: withFilters(search, { ...typed, ...patch }) });
  return (
    <form
      id={id}
      role="search"
      className="solve-card solve-filters"
      hidden={hidden}
      onSubmit={(event) => {
        event.preventDefault();
        go({});
      }}
    >
      <TextInput
        type="search"
        label={t('solve.search.label')}
        placeholder={t('solve.search.placeholder')}
        value={q}
        onChange={setQ}
        enterKeyHint="search"
        width="100%"
      />
      <TextInput
        label={t('solve.tag.label')}
        placeholder={t('solve.tag.placeholder')}
        value={tag}
        onChange={setTag}
        autoCapitalize="none"
        hasAutoCorrect={false}
        hasSpellCheck={false}
        width="100%"
      />
      <Selector
        label={t('solve.filter.state')}
        width="100%"
        options={[ALL, ...questionStates].map((state) => ({
          value: state,
          label: t(`solve.filter.${state as typeof ALL | (typeof questionStates)[number]}`),
        }))}
        value={search.state ?? ALL}
        onChange={(value) => {
          go({ state: questionStates.find((state) => state === value) });
        }}
      />
      <Selector
        label={t('solve.sort.label')}
        width="100%"
        options={sorts.map((sort) => ({ value: sort, label: t(`solve.sort.${sort}`) }))}
        value={search.sort ?? 'new'}
        onChange={(value) => {
          go({ sort: value === 'votes' || value === 'unanswered' ? value : undefined });
        }}
      />
      <div className="solve-filters-end">
        <Button type="submit" variant="secondary" label={t('solve.search.submit')} />
        {Object.keys(search).length > 0 ? (
          <Button
            variant="ghost"
            label={t('solve.reset')}
            onClick={() => void navigate({ to: '/solve', search: {} })}
          />
        ) : null}
      </div>
    </form>
  );
}

/** « Trouver une solution »: the form, with what already exists and Djéli beside it. */
function AskView({
  onClose,
  link,
  title,
  focusField,
}: {
  onClose: () => void;
  link: LinkDraft | undefined;
  /** Already written elsewhere: a search that found nothing. */
  title: string;
  focusField: boolean;
}) {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const create = useCreateQuestion();
  const idempotency = useIdempotencyKey();
  const heading = useRef<HTMLHeadingElement>(null);

  // The view replaces the list: move focus to its heading, as a route change would.
  // Opened by a link while already on the list, it goes straight to the first field.
  useEffect(() => {
    if (focusField) document.querySelector<HTMLElement>('#ask input, #ask textarea')?.focus();
    else heading.current?.focus();
  }, [focusField]);

  const submit = async (draft: QuestionDraft) => {
    const body = {
      title: draft.title,
      body_md: draft.body_md,
      lang: draft.lang,
      tags: draft.tags,
      ...(draft.links.length > 0 ? { links: draft.links } : {}),
    };
    const created = await create.mutateAsync({ body, key: idempotency.keyFor(body) });
    idempotency.settle();
    await navigate({ to: '/questions/$questionId', params: { questionId: created.id } });
  };

  return (
    <div id="ask" className="solve-page">
      <QuestionForm
        mode="create"
        initial={{ title, body: '', tags: [], lang: locale }}
        submitLabel={t('solve.form.submit')}
        onSubmit={submit}
        onCancel={onClose}
        initialLink={link}
        heading={
          <>
            <Trail steps={[{ label: t('nav.solve'), href: '/solve' }]} />
            <h1 ref={heading} tabIndex={-1} className="solve-form-title">
              {t('solve.ask.h1')}
            </h1>
          </>
        }
        aside={(draft) => (
          <>
            <AlreadyHere text={draft.title.trim() || draft.body.trim().slice(0, 120)} />
            <AskAssistant
              question={[draft.title.trim(), draft.body.trim()].filter(Boolean).join('\n\n')}
              hint={t('assistant.ask.draft')}
            />
          </>
        )}
      />
    </div>
  );
}

/** Publishing needs an account: the way to sign in, which comes back to the form with what was already there. */
function SignInToAsk({ search }: { search: SolveSearch }) {
  const { t } = useI18n();
  const next = search.link
    ? `/solve?link=${search.link}`
    : search.title
      ? `/solve?title=${encodeURIComponent(search.title)}`
      : '/solve#ask';
  return (
    <div className="solve-page">
      <Trail steps={[{ label: t('nav.solve'), href: '/solve' }]} />
      <h1 className="solve-form-title">{t('solve.ask.h1')}</h1>
      <section className="solve-card solve-waiting">
        <p>{t('solve.ask.signIn.hint')}</p>
        <Button variant="primary" label={t('solve.ask.signIn')} href={signInHref(next)} />
      </section>
    </div>
  );
}

/**
 * The questions: describe a problem to Djéli, pick a subject, read one list. The address holds the
 * filters, and opens the form (`#ask`, or a linked article or a title already written). Reading is public; asking
 * needs a session.
 */
export function SolvePage() {
  const { t } = useI18n();
  // Router merges the raw search over the validated one: validate again so unknown values go.
  const search = validateSolveSearch(useSearch({ from: '/app/solve' }));
  const hash = useLocation({ select: (location) => location.hash });
  const navigate = useNavigate();
  const session = useSession();
  const link = parseLink(search.link);
  const isAsking = link !== undefined || search.title !== undefined || hash === 'ask';
  // Opened from the list itself, the form takes the focus in its first field, not on its title.
  const [startedOnList] = useState(!isAsking);
  const filters = withFilters(search, { link: undefined, title: undefined });
  const subject = subjects.find((tag) => tag === filters.tag);
  const isFiltered = Object.keys(filters).length > 0;
  const [isOpen, setOpen] = useState(
    Boolean(filters.q ?? filters.state ?? filters.sort ?? (subject ? undefined : filters.tag)),
  );
  const list = useQuestionList(filters);
  const [view, setView] = useListView('solve');
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  const total = list.data?.pages.at(-1)?.total;

  if (isAsking) {
    if (session.isPending) return <LoadingState />;
    if (session.data?.authenticated !== true) return <SignInToAsk search={search} />;
    return (
      <AskView
        link={link}
        title={search.title ?? ''}
        focusField={startedOnList}
        onClose={() => void navigate({ to: '/solve', search: filters, hash: '' })}
      />
    );
  }

  return (
    <div className="solve-page solve-list-page">
      <h1>{t('solve.title')}</h1>
      <AskAssistant question="" label={t('solve.problem')} hint={t('solve.problem.hint')} />
      <div className="solve-bar">
        <FilterChips<(typeof subjects)[number] | typeof OTHER>
          label={t('solve.subject.label')}
          chips={[
            { value: undefined, label: t('solve.subject.all') },
            ...subjects.map((tag) => ({ value: tag, label: t(`solve.subject.${tag}`) })),
          ]}
          // A tag typed behind « Filtrer » is none of the chips, « Tous » included.
          value={filters.tag === undefined ? undefined : (subject ?? OTHER)}
          onChange={(tag) => void navigate({ to: '/solve', search: withFilters(filters, { tag }) })}
        />
        <Button
          variant="ghost"
          size="sm"
          label={t('solve.filter')}
          icon={<Icon icon="funnel" />}
          aria-expanded={isOpen}
          aria-controls="solve-filters"
          onClick={() => {
            setOpen((open) => !open);
          }}
        />
        {items.length > 0 ? <ViewToggle value={view} onChange={setView} /> : null}
      </div>
      <MoreFilters
        key={`${filters.q ?? ''}|${filters.tag ?? ''}`}
        id="solve-filters"
        hidden={!isOpen}
        search={filters}
      />
      {/* Always mounted, so a count that appears later is announced to a screen reader. */}
      <VisuallyHidden as="div" role="status">
        {total === undefined || items.length === 0
          ? ''
          : t(total === 1 ? 'solve.count.one' : 'solve.count.many', { n: total })}
      </VisuallyHidden>
      <section
        aria-label={t('solve.results.label')}
        data-refreshing={list.isPlaceholderData || undefined}
      >
        {list.isPending ? <LoadingState rows={4} /> : null}
        {list.isError && !list.data ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : null}
        {list.data && items.length === 0 ? (
          <EmptyState
            headingLevel={2}
            title={t(isFiltered ? 'solve.empty.title' : 'solve.empty.none')}
            description={t(isFiltered ? 'solve.empty.body' : 'solve.empty.none.body')}
            actions={
              isFiltered ? (
                <Button
                  variant="secondary"
                  label={t('solve.empty.reset')}
                  onClick={() => void navigate({ to: '/solve', search: {} })}
                />
              ) : undefined
            }
          />
        ) : null}
        {items.length > 0 ? (
          <ResultList view={view} label={t('solve.results.label')}>
            {items.map((question) => (
              <QuestionRow key={question.id} question={question} />
            ))}
          </ResultList>
        ) : null}
        {items.length > 0 && list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.fetchNextPage()} />
        ) : null}
        {list.hasNextPage ? (
          <div className="solve-more">
            <Button
              label={t('solve.more')}
              isLoading={list.isFetchingNextPage}
              onClick={() => void list.fetchNextPage()}
            />
          </div>
        ) : null}
      </section>
    </div>
  );
}
