import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Link } from '@astryxdesign/core/Link';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Selector } from '@astryxdesign/core/Selector';
import { useLocation, useNavigate, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import { useSession } from '../../app/session';
import { countryOptions } from '../../components/countries';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { PlusIcon } from '../../components/icons';
import { LoadingState } from '../../components/LoadingState';
import { PageHeader } from '../../components/PageHeader';
import { TagField, toSlug } from '../../components/TagField';
import { topicOf, topicOptions } from '../../components/tagOptions';
import { TopicTag } from '../../components/TopicTag';
import { useListView } from '../../components/useListView';
import { ViewToggle } from '../../components/ViewToggle';
import { useI18n } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { signInHref } from '../solve/signIn';
import './build.css';
import { ProjectGrid, ProjectRows } from './ProjectCard';
import { ProjectForm } from './ProjectForm';
import {
  useCreateNeed,
  useCreateProject,
  useProjectList,
  type Project,
  type ProjectFilters,
} from './queries';
import { validateBuildSearch, type BuildSearch } from './routeSearch';

/**
 * Publishes the project, then its first need when there is one. If only the need fails, the project is already public:
 * the form stays with what was typed, says so, and a new try adds the need alone.
 */
function ProposeForm({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const create = useCreateProject();
  const addNeed = useCreateNeed();
  const [published, setPublished] = useState<string | null>(null);
  return (
    <>
      {published ? (
        <Banner
          status="info"
          title={t('build.seek.failed.title')}
          description={<Link href={`/build/${published}`}>{t('build.seek.failed.open')}</Link>}
          collapsible={false}
        />
      ) : null}
      <ProjectForm
        onCancel={onClose}
        onSubmit={async (body, need) => {
          const projectId = published ?? (await create.mutateAsync(body)).id;
          if (need) {
            try {
              await addNeed.mutateAsync({ projectId, body: need });
            } catch (error) {
              setPublished(projectId);
              throw error;
            }
          }
          await navigate({ to: '/build/$projectId', params: { projectId } });
        }}
      />
    </>
  );
}

/** A copy of the search without one key, so a cleared filter leaves the address. */
function without(search: BuildSearch, key: keyof BuildSearch): BuildSearch {
  return Object.fromEntries(Object.entries(search).filter(([name]) => name !== key));
}

/** The known skills, plus the one in the address when nobody described it, so the field never looks empty. */
function skillOptions(current: string | undefined, locale: Locale) {
  const known = topicOptions(locale);
  return current && !known.some((option) => option.value === current)
    ? [{ value: current, label: current }, ...known]
    : known;
}

/** A sentence with its figures in bold. */
function strongFigures(sentence: string) {
  return sentence
    .split(/(\d+)/)
    .map((part, index) => (index % 2 === 1 ? <b key={index}>{part}</b> : part));
}

/** « 16 projets dans 11 pays, 69 demandes ouvertes »: the last two only once every project is on the page. */
function Summary({
  total,
  items,
  isComplete,
}: {
  total: number;
  items: readonly Project[];
  isComplete: boolean;
}) {
  const { t } = useI18n();
  const count = t(total === 1 ? 'build.count.one' : 'build.count.many', { n: total });
  if (!isComplete) return strongFigures(count);
  const countries = new Set(items.flatMap((project) => project.country_code ?? [])).size;
  const needs = items.reduce((sum, project) => sum + project.open_needs_count, 0);
  const sentence = [
    count,
    countries > 1 ? ` ${t('build.count.countries', { n: countries })}` : '',
    needs > 0
      ? `, ${t(needs === 1 ? 'build.count.needs.one' : 'build.count.needs.many', { n: needs })}`
      : '',
  ].join('');
  return strongFigures(sentence);
}

/** The technologies of the projects on the page that have an official logo, the chosen one first. One at a time. */
function Technologies({
  items,
  isComplete,
  chosen,
  onChoose,
}: {
  items: readonly Project[];
  /** Every project is on the page: only then is a count true. */
  isComplete: boolean;
  chosen: string | undefined;
  onChoose: (technology: string | undefined) => void;
}) {
  const { t } = useI18n();
  const seen = items.flatMap((project) => project.technologies).filter((id) => topicOf(id)?.logo);
  const ids = [...new Set([...(chosen ? [chosen] : []), ...seen])];
  if (ids.length === 0) return null;
  const countOf = (id: string) =>
    items.filter((project) => project.technologies.includes(id)).length;
  return (
    <div className="build-techs" role="group" aria-label={t('build.filter.technology')}>
      {ids.map((id) => (
        <button
          key={id}
          type="button"
          aria-pressed={id === chosen}
          onClick={() => {
            onChoose(id === chosen ? undefined : id);
          }}
        >
          <TopicTag id={id} />
          {isComplete ? <small>{countOf(id)}</small> : null}
        </button>
      ))}
    </div>
  );
}

/**
 * The name, the country and the skill in one row, held in the address. An address may also carry
 * `stage`, `open` and `sort`: they still apply, and the cross clears them with the rest.
 */
function Filters({
  value,
  seenCountries,
  onChange,
}: {
  value: ProjectFilters;
  seenCountries: readonly string[];
  onChange: (next: ProjectFilters) => void;
}) {
  const { t, locale } = useI18n();
  const [q, setQ] = useState(value.q ?? '');
  const active = Object.keys(value).length > 0;
  const apply = (next: ProjectFilters) => {
    onChange(next);
  };
  const submit = () => {
    const text = q.trim();
    apply(text ? { ...value, q: text } : without(value, 'q'));
  };
  // The raw value goes through the same validation as the address, so only a known one stays.
  const withKey = (key: 'country' | 'skill', picked: string | null): BuildSearch =>
    picked ? validateBuildSearch({ ...value, [key]: picked }) : without(value, key);
  return (
    <form
      role="search"
      aria-label={t('build.filters.label')}
      className="build-filters"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="build-filters-search">
        <TextInput
          type="search"
          label={t('build.search.label')}
          isLabelHidden
          placeholder={t('build.search.placeholder')}
          startIcon={<Icon icon="search" />}
          value={q}
          onChange={setQ}
          onEnter={submit}
          autoComplete="off"
          width="100%"
        />
      </div>
      <Selector
        label={t('build.filter.country')}
        isLabelHidden
        placeholder={t('build.filter.country.any')}
        hasClear
        hasSearch
        options={countryOptions(
          [...seenCountries, ...(value.country ? [value.country] : [])],
          locale,
        )}
        value={value.country ?? null}
        onChange={(picked) => {
          apply(withKey('country', picked));
        }}
      />
      <TagField
        label={t('build.filter.skill')}
        isLabelHidden
        placeholder={t('build.filter.skill.any')}
        options={skillOptions(value.skill, locale)}
        normalize={toSlug}
        max={1}
        value={value.skill ? [value.skill] : []}
        onChange={([picked]) => {
          apply(withKey('skill', picked ?? null));
        }}
      />
      {active ? (
        <IconButton
          variant="ghost"
          label={t('build.filter.resetIcon')}
          icon={<Icon icon="close" />}
          onClick={() => {
            setQ('');
            apply({});
          }}
        />
      ) : null}
    </form>
  );
}

/**
 * The projects as cards, with the filters kept in the URL. Reading is public; proposing a
 * project needs a session.
 */
export function BuildPage() {
  const { t } = useI18n();
  const session = useSession();
  const navigate = useNavigate();
  // Router merges the raw parent search over the validated one: validate again here.
  const filters = validateBuildSearch(useSearch({ from: '/app/build' }));
  // « Publier un projet » of the home opens the form at once.
  const hash = useLocation({ select: (location) => location.hash });
  const [proposing, setProposing] = useState(hash === 'publier');
  const list = useProjectList(filters);
  const [view, setView] = useListView('build');
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  const total = list.data?.pages.at(-1)?.total;
  const signedIn = session.data?.authenticated === true;
  const filtered =
    filters.q !== undefined ||
    filters.open !== undefined ||
    filters.stage !== undefined ||
    filters.country !== undefined ||
    filters.skill !== undefined ||
    filters.technology !== undefined;
  const go = (next: BuildSearch) => {
    void navigate({ to: '/build', search: next });
  };
  const clearFilters = () => {
    go({});
  };
  const seenCountries = items.flatMap((project) =>
    project.country_code ? [project.country_code] : [],
  );

  return (
    <div className="ui-page">
      <PageHeader
        title={t('build.title')}
        lead={t('build.lede')}
        actions={
          proposing && signedIn ? undefined : signedIn ? (
            <Button
              variant="primary"
              label={t('build.propose')}
              icon={<Icon icon={PlusIcon} />}
              onClick={() => {
                setProposing(true);
              }}
            />
          ) : session.isPending ? undefined : (
            <Button
              variant="primary"
              label={t('build.propose.signIn')}
              href={signInHref('/build')}
            />
          )
        }
      />
      {proposing && signedIn ? (
        <div className="ui-panel">
          <ProposeForm
            onClose={() => {
              setProposing(false);
            }}
          />
        </div>
      ) : null}
      <Filters key={filters.q ?? ''} value={filters} seenCountries={seenCountries} onChange={go} />
      <section
        className="build-results"
        aria-label={t('build.results.label')}
        data-refreshing={list.isPlaceholderData || undefined}
      >
        {/* Always mounted, so a count that appears later is announced. */}
        <div className="build-summary-line">
          <p className="build-summary" aria-live="polite">
            {total === undefined || items.length === 0 ? null : (
              <Summary total={total} items={items} isComplete={!list.hasNextPage} />
            )}
          </p>
          {items.length > 0 ? <ViewToggle value={view} onChange={setView} /> : null}
        </div>
        <Technologies
          items={items}
          isComplete={!list.hasNextPage}
          chosen={filters.technology}
          onChoose={(technology) => {
            go(technology ? { ...filters, technology } : without(filters, 'technology'));
          }}
        />
        {list.isPending ? <LoadingState rows={4} /> : null}
        {list.isError && !list.data ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : null}
        {list.data && items.length === 0 ? (
          filtered ? (
            <EmptyState
              headingLevel={3}
              title={t('build.filtered.title')}
              description={t('build.filtered.body')}
              actions={<Button label={t('build.filter.reset')} onClick={clearFilters} />}
            />
          ) : (
            <EmptyState
              headingLevel={3}
              title={t('build.empty.title')}
              description={t('build.empty.body')}
            />
          )
        ) : null}
        {items.length > 0 ? (
          <>
            {view === 'cards' ? (
              <ProjectGrid label={t('build.results.label')} projects={items} />
            ) : (
              <ProjectRows label={t('build.results.label')} projects={items} />
            )}
            {list.isError ? (
              <ErrorState error={list.error} onRetry={() => void list.fetchNextPage()} />
            ) : null}
            {list.hasNextPage ? (
              <HStack hAlign="center">
                <Button
                  label={t('build.more')}
                  isLoading={list.isFetchingNextPage}
                  onClick={() => void list.fetchNextPage()}
                />
              </HStack>
            ) : null}
          </>
        ) : null}
      </section>
    </div>
  );
}
