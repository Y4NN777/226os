import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { HStack } from '@astryxdesign/core/HStack';
import { Link } from '@astryxdesign/core/Link';
import { Selector } from '@astryxdesign/core/Selector';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { useNavigate, useSearch } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { ApiError } from '../../api/http';
import { countryOptions } from '../../components/countries';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { PageHeader } from '../../components/PageHeader';
import { Section } from '../../components/Section';
import { supportMail } from '../../components/support';
import { TagField, toSlug } from '../../components/TagField';
import { languageOptions, topicOptions } from '../../components/tagOptions';
import { useListView } from '../../components/useListView';
import { ViewToggle } from '../../components/ViewToggle';
import { useI18n } from '../../i18n/I18nProvider';
import { FilterChips } from '../discover/FilterChips';
import { LatestSetups } from '../setups/placements';
import { GithubDevCard } from './GithubDevCard';
import { PersonCard } from './PersonCard';
import { useProfileDirectory } from './queries';
import { validateConnectSearch, type ConnectSearch } from './routeSearch';
import './connect.css';

/** What the chips choose; `all` is the absence of a source in the address. */
const sources = ['all', 'members', 'github'] as const;

/** Every choice applies at once, so the line has no submit button. */
function Filters({
  search,
  seenCountries,
  end,
}: {
  search: ConnectSearch;
  seenCountries: readonly string[];
  /** What closes the line: the cards / list switch. */
  end: ReactNode;
}) {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const active = Object.keys(search).length > 0;
  const go = (next: ConnectSearch) => {
    void navigate({ to: '/connect', search: next });
  };
  /** The current filters with `name` set to `value`, or without it. */
  const choose = <K extends keyof ConnectSearch>(name: K, value: ConnectSearch[K] | null) => {
    const next: ConnectSearch = { ...search };
    if (value) next[name] = value;
    else Reflect.deleteProperty(next, name);
    go(next);
  };
  const { country, language, skill } = search;
  return (
    <div
      role="group"
      aria-label={t('connect.filters.label')}
      className="filter-bar connect-filters"
    >
      <div className="connect-filter">
        <Selector
          label={t('connect.country.label')}
          isLabelHidden
          placeholder={t('connect.country.placeholder')}
          hasClear
          hasSearch
          width="100%"
          options={countryOptions([...seenCountries, ...(country ? [country] : [])], locale)}
          value={country ?? null}
          onChange={(value) => {
            choose('country', value);
          }}
        />
      </div>
      <div className="connect-filter">
        <Selector
          label={t('connect.language.label')}
          isLabelHidden
          placeholder={t('connect.language.placeholder')}
          hasClear
          hasSearch
          width="100%"
          options={languageOptions(locale, language ? [language] : [])}
          value={language ?? null}
          onChange={(value) => {
            choose('language', value);
          }}
        />
      </div>
      <div className="connect-filter connect-skill">
        <TagField
          label={t('connect.skill.label')}
          placeholder={t('connect.skill.label')}
          options={topicOptions(locale)}
          normalize={toSlug}
          max={1}
          value={skill ? [skill] : []}
          onChange={([value]) => {
            choose('skill', value ?? null);
          }}
        />
      </div>
      <FilterChips
        label={t('connect.source.label')}
        options={sources.map((value) => ({ value, label: t(`connect.source.${value}`) }))}
        value={search.source ?? 'all'}
        onChange={(value) => {
          choose('source', value === 'all' ? null : value);
        }}
      />
      {active ? (
        <Button
          variant="ghost"
          size="sm"
          label={t('connect.reset')}
          onClick={() => {
            go({});
          }}
        />
      ) : null}
      {end}
    </div>
  );
}

/** A 429 names the wait the server asked for; every other failure uses the shared state. */
function LoadFailure({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useI18n();
  if (!(error instanceof ApiError) || error.code !== 'RATE_LIMITED') {
    return <ErrorState error={error} onRetry={onRetry} />;
  }
  return (
    <div role="alert">
      <Banner
        status="warning"
        title={
          error.retryAfter
            ? t('connect.rate', { seconds: error.retryAfter })
            : t('connect.rate.now')
        }
        collapsible={false}
        endContent={<Button label={t('state.retry')} onClick={onRetry} />}
      />
    </div>
  );
}

/** Where the external entries come from, when they were generated, and how to be removed (ADR-0016). */
function ExternalFooter({ generatedAt }: { generatedAt: string }) {
  const { t, locale } = useI18n();
  const date = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(generatedAt));
  // ADR-0016 point 6: a private mail, never a public issue. Null while the mailbox is not open.
  const removal = supportMail('Retrait de l’annuaire Connect');
  return (
    <Text as="p" type="supporting">
      <span>{t('connect.external.footer', { date })}</span> ·{' '}
      {removal ? (
        <Link href={removal}>{t('connect.external.optout')}</Link>
      ) : (
        <span>{t('connect.external.optout.closed')}</span>
      )}
    </Text>
  );
}

/**
 * `connect`: the people directory, filtered by the URL. Members open to collaboration come first; public
 * GitHub developers ranked by committers.top follow in their own labelled list (ADR-0016).
 */
export function ConnectPage() {
  const { t } = useI18n();
  // Router merges the raw parent search over the validated one, so invalid values are dropped again here.
  const search = validateConnectSearch(useSearch({ from: '/app/connect' }));
  const list = useProfileDirectory(search);
  const [view, setView] = useListView('connect');
  const navigate = useNavigate();
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  const external = list.data?.pages.flatMap((page) => page.external) ?? [];
  const seenCountries = [
    ...items.flatMap((person) => (person.country ? [person.country] : [])),
    ...external.map((dev) => dev.country),
  ];
  const firstExternal = external[0];
  const filtered = Object.keys(search).length > 0;
  const showMembers = search.source !== 'github' && (items.length > 0 || external.length === 0);
  const empty = list.data !== undefined && items.length === 0 && external.length === 0;

  // Loading, failure and the empty state sit in the first section on the page.
  const status = (
    <>
      {list.isPending ? <LoadingState rows={4} /> : null}
      {list.isError && !list.data ? (
        <LoadFailure error={list.error} onRetry={() => void list.refetch()} />
      ) : null}
      {empty ? (
        <EmptyState
          headingLevel={3}
          title={t(filtered ? 'connect.empty.filtered.title' : 'connect.empty.title')}
          {...(filtered
            ? {
                description: t('connect.empty.filtered.body'),
                actions: (
                  <Button
                    label={t('connect.reset')}
                    onClick={() => void navigate({ to: '/connect', search: {} })}
                  />
                ),
              }
            : {})}
        />
      ) : null}
    </>
  );
  const more = (
    <>
      {list.isError && list.data ? (
        <LoadFailure error={list.error} onRetry={() => void list.fetchNextPage()} />
      ) : null}
      {list.hasNextPage ? (
        <HStack hAlign="center">
          <Button
            label={t('connect.more')}
            isLoading={list.isFetchingNextPage}
            onClick={() => void list.fetchNextPage()}
          />
        </HStack>
      ) : null}
    </>
  );

  return (
    <div className="ui-page connect-page">
      <PageHeader title={t('connect.title')} lead={t('connect.lede')} />
      <LatestSetups next={t('connect.people')} />
      <Filters
        search={search}
        seenCountries={seenCountries}
        end={empty || !list.data ? null : <ViewToggle value={view} onChange={setView} />}
      />
      <div className="connect-results" data-refreshing={list.isPlaceholderData || undefined}>
        {showMembers ? (
          <Section title={t('connect.results.label')}>
            {status}
            {items.length > 0 ? (
              <VStack gap={4}>
                <ul
                  className={view === 'cards' ? 'connect-grid' : 'connect-grid is-list'}
                  aria-label={t('connect.results.label')}
                >
                  {items.map((person) => (
                    <PersonCard key={person.username} person={person} />
                  ))}
                </ul>
                {external.length === 0 ? more : null}
              </VStack>
            ) : null}
          </Section>
        ) : null}
        {!showMembers || external.length > 0 ? (
          <Section title={t('connect.external.title')}>
            {showMembers ? null : status}
            {external.length > 0 ? (
              <VStack gap={4}>
                <Text as="p" type="supporting">
                  {t('connect.external.lede')}{' '}
                  <Link href="/inscription">{t('connect.external.join')}</Link>
                </Text>
                <ul
                  className={view === 'cards' ? 'connect-grid' : 'connect-grid is-list'}
                  aria-label={t('connect.external.title')}
                >
                  {external.map((dev) => (
                    <GithubDevCard key={`${dev.country}/${dev.login}`} dev={dev} />
                  ))}
                </ul>
                {more}
                {firstExternal ? <ExternalFooter generatedAt={firstExternal.generated_at} /> : null}
              </VStack>
            ) : null}
          </Section>
        ) : null}
      </div>
    </div>
  );
}
