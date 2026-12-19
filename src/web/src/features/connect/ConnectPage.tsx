import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Divider } from '@astryxdesign/core/Divider';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { Link } from '@astryxdesign/core/Link';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Selector } from '@astryxdesign/core/Selector';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { ApiError } from '../../api/http';
import { countryOptions } from '../../components/countries';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { CodeIcon, GlobeIcon, UsersIcon, type SvgIcon } from '../../components/icons';
import { List } from '../../components/List';
import { LoadingState } from '../../components/LoadingState';
import { PageHeader } from '../../components/PageHeader';
import { Section } from '../../components/Section';
import { StatusBadge } from '../../components/StatusBadge';
import { supportMail } from '../../components/support';
import { TagField, toSlug } from '../../components/TagField';
import { languageOptions, tagOptions } from '../../components/tagOptions';
import { useI18n } from '../../i18n/I18nProvider';
import { GithubDevRow } from './GithubDevRow';
import { PersonRow } from './PersonRow';
import { useProfileDirectory } from './queries';
import { validateConnectSearch, type ConnectSearch } from './routeSearch';
import './connect.css';

/** Every choice applies at once, so the bar has no submit button. */
function Filters({
  search,
  seenCountries,
}: {
  search: ConnectSearch;
  seenCountries: readonly string[];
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
      className="ui-panel ui-filter-bar connect-filter-panel"
    >
      <HStack gap={3} vAlign="end" wrap="wrap">
        <Selector
          label={t('connect.country.label')}
          placeholder={t('connect.country.placeholder')}
          hasClear
          hasSearch
          options={countryOptions([...seenCountries, ...(country ? [country] : [])], locale)}
          value={country ?? null}
          onChange={(value) => {
            choose('country', value);
          }}
        />
        <Selector
          label={t('connect.language.label')}
          placeholder={t('connect.language.placeholder')}
          hasClear
          hasSearch
          options={languageOptions(locale, language ? [language] : [])}
          value={language ?? null}
          onChange={(value) => {
            choose('language', value);
          }}
        />
        <div className="connect-skill">
          <TagField
            label={t('connect.skill.label')}
            placeholder={t('connect.skill.placeholder')}
            options={tagOptions}
            normalize={toSlug}
            max={1}
            value={skill ? [skill] : []}
            onChange={([value]) => {
              choose('skill', value ?? null);
            }}
          />
        </div>
        <SegmentedControl
          label={t('connect.source.label')}
          value={search.source ?? 'all'}
          onChange={(value) => {
            choose('source', value === 'members' || value === 'github' ? value : null);
          }}
        >
          <SegmentedControlItem value="all" label={t('connect.source.all')} />
          <SegmentedControlItem value="members" label={t('connect.source.members')} />
          <SegmentedControlItem value="github" label={t('connect.source.github')} />
        </SegmentedControl>
        {active ? (
          <Button
            variant="ghost"
            label={t('connect.reset')}
            onClick={() => {
              go({});
            }}
          />
        ) : null}
      </HStack>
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

/** The spaces announced as « Bientôt »; none has a route yet. */
const spaces: readonly {
  key: 'country' | 'tech' | 'topic';
  icon: SvgIcon;
}[] = [
  { key: 'country', icon: GlobeIcon },
  { key: 'tech', icon: CodeIcon },
  { key: 'topic', icon: UsersIcon },
];

/**
 * The spaces block the DISCLAIMER keeps on Connect, labelled « Bientôt » once: plain rows with no
 * link or action, so nothing looks usable before it is.
 */
function SpacesSoon() {
  const { t } = useI18n();
  return (
    <div className="connect-spaces">
      <Section
        title={t('connect.spaces.title')}
        titleAside={<StatusBadge kind="later" label={t('connect.spaces.badge')} />}
      >
        <Text as="p" type="supporting">
          {t('connect.soon')}
        </Text>
        <div className="ui-panel connect-spaces-panel">
          <VStack as="ul" gap={0}>
            {spaces.map((space, index) => (
              <li key={space.key}>
                <HStack gap={3} vAlign="start" wrap="nowrap" paddingBlock={2}>
                  <Icon icon={space.icon} color="secondary" />
                  <Text weight="semibold">{t(`connect.space.${space.key}`)}</Text>
                </HStack>
                {index < spaces.length - 1 ? <Divider variant="subtle" /> : null}
              </li>
            ))}
          </VStack>
        </div>
      </Section>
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
      <PageHeader
        title={t('connect.title')}
        breadcrumbs={[{ label: t('nav.home'), href: '/' }, { label: t('connect.title') }]}
        lead={t('connect.lede')}
      />
      <Filters search={search} seenCountries={seenCountries} />
      <div className="connect-results">
        {showMembers ? (
          <Section title={t('connect.results.label')}>
            {status}
            {items.length > 0 ? (
              <VStack gap={4}>
                <List label={t('connect.results.label')}>
                  {items.map((person) => (
                    <PersonRow key={person.username} person={person} />
                  ))}
                </List>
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
                <List label={t('connect.external.title')}>
                  {external.map((dev) => (
                    <GithubDevRow key={`${dev.country}/${dev.login}`} dev={dev} />
                  ))}
                </List>
                {more}
                {firstExternal ? <ExternalFooter generatedAt={firstExternal.generated_at} /> : null}
              </VStack>
            ) : null}
          </Section>
        ) : null}
      </div>
      <SpacesSoon />
    </div>
  );
}
