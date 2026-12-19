import { Button } from '@astryxdesign/core/Button';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Selector } from '@astryxdesign/core/Selector';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VisuallyHidden } from '@astryxdesign/core/VisuallyHidden';
import { VStack } from '@astryxdesign/core/VStack';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { countryOptions } from '../../components/countries';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { CompassIcon } from '../../components/icons';
import { ResultList } from '../../components/ResultList';
import { LoadingState } from '../../components/LoadingState';
import { PageHeader } from '../../components/PageHeader';
import { useListView } from '../../components/useListView';
import { ViewToggle } from '../../components/ViewToggle';
import { useI18n } from '../../i18n/I18nProvider';
import type { MessageKey } from '../../i18n/messages';
import { categoryLabel } from './categories';
import { FilterChips } from './FilterChips';
import { needOf, needs, type Need } from './needs';
import { useKnownNeeds, useResourceList } from './queries';
import { ResourceRow } from './ResourceRow';
import { validateDiscoverSearch, type DiscoverSearch } from './routeSearch';
import './discover.css';

type SearchPatch = { [K in keyof DiscoverSearch]?: DiscoverSearch[K] | undefined };

/** Applies a patch to the URL filters; an undefined value removes the filter. */
function patched(base: DiscoverSearch, patch: SearchPatch): DiscoverSearch {
  const entries = Object.entries({ ...base, ...patch }).filter(([, value]) => value !== undefined);
  return Object.fromEntries(entries);
}

/** Results count from the API total, which covers every page. */
function countText(n: number, t: (key: MessageKey, p?: { n: number }) => string) {
  return n === 1 ? t('discover.count.one') : t('discover.count.other', { n });
}

/** The value of « Afrique de l’Ouest » in the country menu; it is the region of the address, not a country. */
const WEST = 'west';

/** The filters on one line: the text, the place, then what one is looking for. */
function Filters({
  search,
  seenCountries,
  onChange,
  end,
}: {
  search: DiscoverSearch;
  seenCountries: readonly string[];
  onChange: (patch: SearchPatch) => void;
  /** What closes the line: the cards / list switch. */
  end: ReactNode;
}) {
  const { t, locale } = useI18n();
  const [draft, setDraft] = useState(search.q ?? '');
  const known = useKnownNeeds(search);
  const pressed = search.need ?? (search.category ? needOf(search.category) : 'all');
  const chips = needs.filter((need) => need === pressed || known.includes(need));
  return (
    <div className="filter-bar">
      <form
        role="search"
        className="discover-search"
        onSubmit={(event) => {
          event.preventDefault();
          onChange({ q: draft.trim() || undefined });
        }}
      >
        <TextInput
          type="search"
          startIcon={<Icon icon="search" />}
          label={t('discover.search.label')}
          isLabelHidden
          placeholder={t('discover.search.label')}
          value={draft}
          onChange={setDraft}
          enterKeyHint="search"
          width="100%"
        />
      </form>
      <div className="discover-country">
        <Selector
          label={t('discover.country.label')}
          isLabelHidden
          placeholder={t('discover.region.all')}
          options={[
            { value: WEST, label: t('discover.region.west') },
            ...countryOptions(
              [...seenCountries, ...(search.country ? [search.country] : [])],
              locale,
            ),
          ]}
          hasClear
          hasSearch
          width="100%"
          value={search.country ?? (search.region === 'west' ? WEST : null)}
          onChange={(value) => {
            onChange(
              value === WEST
                ? { region: 'west', country: undefined }
                : { region: undefined, country: value || undefined },
            );
          }}
        />
      </div>
      <FilterChips<Need | 'all'>
        label={t('discover.need.label')}
        options={[
          { value: 'all', label: t('discover.need.all') },
          ...chips.map((need) => ({ value: need, label: t(`discover.need.${need}`) })),
        ]}
        value={pressed}
        onChange={(value) => {
          onChange({ need: value === 'all' ? undefined : value, category: undefined });
        }}
      />
      {end}
    </div>
  );
}

/**
 * The resource catalogue: one line of filters kept in the URL, then one list of rows. Public to read.
 */
export function DiscoverPage() {
  const { t } = useI18n();
  const search = validateDiscoverSearch(useSearch({ from: '/app/discover' }));
  const navigate = useNavigate();
  const list = useResourceList(search);
  const [view, setView] = useListView('discover');
  const westView = search.region === 'west' && search.country === undefined;
  const hasFilters = Object.keys(search).length > 0;
  // Filters no menu shows: they only come from an address, so the page must name them or let them go.
  const hasHiddenFilter = search.type !== undefined || search.sort !== undefined;
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  const total = list.data?.pages[0]?.total;

  const change = (patch: SearchPatch) =>
    void navigate({ to: '/discover', search: patched(search, patch) });
  const reset = () => void navigate({ to: '/discover', search: {} });

  return (
    <div className="ui-page discover-page">
      <PageHeader title={t('discover.title')} lead={t('discover.lede')} />
      <Filters
        key={search.q ?? ''}
        search={search}
        seenCountries={items.flatMap((item) => item.countries)}
        onChange={change}
        end={items.length > 0 ? <ViewToggle value={view} onChange={setView} /> : null}
      />
      {search.category ? (
        <HStack gap={1} vAlign="center">
          <Text type="supporting">
            {t('discover.category.active', { name: categoryLabel(search.category, t) })}
          </Text>
          <IconButton
            size="sm"
            variant="ghost"
            label={t('discover.category.remove')}
            icon={<Icon icon="close" />}
            onClick={() => {
              change({ category: undefined });
            }}
          />
        </HStack>
      ) : null}
      {hasHiddenFilter && items.length > 0 ? (
        <HStack>
          <Button variant="ghost" size="sm" label={t('discover.reset')} onClick={reset} />
        </HStack>
      ) : null}
      <section
        aria-labelledby="discover-results-h"
        className="ui-section"
        data-refreshing={list.isPlaceholderData || undefined}
      >
        {/* Keeps the outline h1 > h2 > h3 for the rows. */}
        <VisuallyHidden as="h2" id="discover-results-h">
          {t('discover.results.label')}
        </VisuallyHidden>
        {/* Always mounted, so a count that appears later is announced. */}
        <VisuallyHidden as="p" aria-live="polite">
          {items.length > 0 && total !== undefined ? countText(total, t) : null}
        </VisuallyHidden>
        {list.isPending ? <LoadingState rows={4} /> : null}
        {list.isError && !list.data ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : null}
        {list.data && items.length === 0 ? (
          <EmptyState
            headingLevel={3}
            icon={CompassIcon}
            title={t('discover.empty.title')}
            description={t(westView ? 'discover.empty.west' : 'discover.empty.other')}
            actions={
              hasFilters ? (
                <HStack gap={2} hAlign="center" wrap="wrap">
                  {westView ? (
                    <Button
                      label={t('discover.empty.west.action')}
                      onClick={() => {
                        change({ region: undefined });
                      }}
                    />
                  ) : null}
                  <Button variant="secondary" label={t('discover.reset')} onClick={reset} />
                </HStack>
              ) : undefined
            }
          />
        ) : null}
        {items.length > 0 ? (
          <VStack gap={3}>
            <ResultList view={view} label={t('discover.results.label')}>
              {items.map((resource) => (
                <ResourceRow key={resource.id} resource={resource} />
              ))}
            </ResultList>
            {list.isError ? (
              <ErrorState error={list.error} onRetry={() => void list.fetchNextPage()} />
            ) : null}
            {list.hasNextPage ? (
              <HStack hAlign="center">
                <Button
                  label={t('discover.more')}
                  isLoading={list.isFetchingNextPage}
                  onClick={() => void list.fetchNextPage()}
                />
              </HStack>
            ) : null}
          </VStack>
        ) : null}
      </section>
    </div>
  );
}
