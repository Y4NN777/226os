import { Button } from '@astryxdesign/core/Button';
import { Icon } from '@astryxdesign/core/Icon';
import { Link } from '@astryxdesign/core/Link';
import { Selector } from '@astryxdesign/core/Selector';
import { VisuallyHidden } from '@astryxdesign/core/VisuallyHidden';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useId } from 'react';
import { useSession } from '../../app/session';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { FilterChips } from '../../components/FilterChips';
import { BookIcon, EditIcon } from '../../components/icons';
import { ListRow } from '../../components/List';
import { LoadingState } from '../../components/LoadingState';
import { Meta } from '../../components/Meta';
import { RouterAnchor } from '../../components/RouterAnchor';
import { Illustration, Thumbnail } from '../../components/Thumbnail';
import { ResultList } from '../../components/ResultList';
import { TopicList } from '../../components/TopicTag';
import { useListView } from '../../components/useListView';
import { ViewToggle } from '../../components/ViewToggle';
import { useI18n } from '../../i18n/I18nProvider';
import './learn.css';
import { angleOf, AnglePill, AuthorLine, AuthorName, isSingular } from './present';
import {
  articleFilters,
  seriesFilters,
  useArticleList,
  useSeriesDetails,
  useSeriesList,
  type ArticleSummary,
  type SeriesSummary,
  type TrainingSeries,
} from './queries';
import { validateLearnSearch, type LearnSearch, type LearnType } from './routeSearch';
import { Steps, stepsOf } from './Steps';
import { topicCodes, topicKey } from './topics';

/**
 * The article that opens the page: the most recent one that is not a step of a series. Its picture is a second way
 * to it for a pointer only; the keyboard and the screen readers have the title.
 */
function Featured({ article }: { article: ArticleSummary }) {
  const href = `/apprendre/articles/${article.id}`;
  return (
    <article className="learn-card learn-featured">
      <div>
        <AnglePill type={article.type} />
        <h2 lang={article.lang}>
          <Link href={href} type="inherit" color="inherit">
            {article.title}
          </Link>
        </h2>
        {article.summary ? (
          <p className="learn-featured-sum" lang={article.lang}>
            {article.summary}
          </p>
        ) : null}
        <Meta>
          <AuthorLine author={article.author} />
        </Meta>
      </div>
      <RouterAnchor href={href} tabIndex={-1} aria-hidden="true">
        <Illustration
          name={article.title}
          tags={article.tags}
          cover={article.cover}
          kind={angleOf(article.type)}
        />
      </RouterAnchor>
    </article>
  );
}

function ArticleRow({ article }: { article: ArticleSummary }) {
  return (
    <ListRow
      title={article.title}
      lead={
        <Thumbnail
          name={article.title}
          tags={article.tags}
          cover={article.cover}
          kind={angleOf(article.type)}
        />
      }
      href={`/apprendre/articles/${article.id}`}
      lang={article.lang}
      {...(article.summary ? { excerpt: article.summary } : {})}
      meta={
        <Meta>
          <AnglePill type={article.type} />
          {article.tags.length > 0 ? <TopicList ids={article.tags} /> : null}
          <AuthorName author={article.author} />
        </Meta>
      }
    />
  );
}

/** A series in the list: its title, what it is, and its steps when they could be loaded. */
function SeriesRow({
  series,
  detail,
}: {
  series: SeriesSummary;
  detail: TrainingSeries | undefined;
}) {
  const { t, locale } = useI18n();
  const steps = detail ? stepsOf(detail) : [];
  const n = series.lesson_count;
  return (
    <li className="learn-series-row">
      <h3 lang={series.lang}>
        <Link href={`/apprendre/suites/${series.id}`} type="inherit" color="inherit">
          {series.title}
        </Link>
      </h3>
      <p>
        {t(isSingular(n, locale) ? 'learn.series.count.one' : 'learn.series.count.many', { n })}
      </p>
      {steps.length > 0 ? <Steps steps={steps} lang={series.lang} label={series.title} /> : null}
    </li>
  );
}

const itemsOf = <T,>(data: { pages: { items: T[] }[] } | undefined): T[] =>
  data?.pages.flatMap((page) => page.items) ?? [];

/**
 * `apprendre`: one article first, the angles and one theme, one list, then the series to
 * follow in order. An article that is a step is shown in its series, not a second time in the list.
 */
export function LearnPage() {
  const { t } = useI18n();
  // Router merges the raw parent search over the validated one, so unknown values are dropped again here.
  const search = validateLearnSearch(useSearch({ from: '/app/apprendre' }));
  const navigate = useNavigate();
  const browseId = useId();
  const session = useSession();
  const member = session.data?.authenticated === true;
  const isFiltered = Object.keys(search).length > 0;

  // Without filters these are the same cached lists as the filtered ones.
  const everything = useArticleList({});
  const everySeries = useSeriesList({});
  const articles = useArticleList(articleFilters(search));
  // listTrainingSeries has no text search.
  const series = useSeriesList(seriesFilters(search), !search.q);
  const seriesItems = search.q ? [] : itemsOf(series.data);
  const details = useSeriesDetails(
    [...itemsOf(everySeries.data), ...seriesItems].map((item) => item.id),
  );

  const stepIds = (items: readonly SeriesSummary[]) =>
    new Set(
      items.flatMap((item) => details.byId.get(item.id)?.lessons.map((s) => s.article_id) ?? []),
    );
  const matching = itemsOf(articles.data).filter(
    (item) => !search.type || angleOf(item.type) === angleOf(search.type),
  );
  // With an angle chosen, a series is shown when one of its steps has that angle.
  const shownSeries = seriesItems.filter((item) => {
    if (!search.type) return true;
    const steps = stepIds([item]);
    return matching.some((article) => steps.has(article.id));
  });
  const allSteps = stepIds(itemsOf(everySeries.data));
  const featured = itemsOf(everything.data).find((item) => !allSteps.has(item.id));
  const shownSteps = stepIds(shownSeries);
  const rows = matching.filter(
    (item) => !shownSteps.has(item.id) && (isFiltered || item.id !== featured?.id),
  );
  const hasExperiment =
    search.type === 'experiment' ||
    itemsOf(everything.data).some((item) => angleOf(item.type) === 'experiment');

  // Steps of a later page arrive after their series: the list on screen does not go away for them.
  const firstSeries = [everySeries, series].flatMap((list) => list.data?.pages[0]?.items ?? []);
  const isPending =
    articles.isPending ||
    (!search.q && series.isPending) ||
    firstSeries.some((item) => details.pending.has(item.id));
  const articlesFailed = articles.isError && !articles.data;
  const seriesFailed = !search.q && series.isError && !series.data;
  const isEmpty =
    !isPending &&
    !articlesFailed &&
    !seriesFailed &&
    rows.length === 0 &&
    shownSeries.length === 0 &&
    !articles.hasNextPage &&
    !series.hasNextPage;
  // Chosen by a shared address, without a control of their own here.
  const hasOtherFilter = Boolean(search.q ?? search.level ?? search.lang);

  const [view, setView] = useListView('learn');
  const go = (next: LearnSearch) => void navigate({ to: '/apprendre', search: next });
  const change = <K extends 'type' | 'topic'>(key: K, value: LearnSearch[K] | undefined) => {
    const next = { ...search };
    if (value === undefined) Reflect.deleteProperty(next, key);
    else next[key] = value;
    go(next);
  };
  const angles: { value: LearnType | undefined; label: string }[] = [
    { value: undefined, label: t('learn.angle.all') },
    { value: 'article', label: t('kind.understand') },
    { value: 'tutorial', label: t('kind.apply') },
    ...(hasExperiment ? [{ value: 'experiment' as const, label: t('kind.experiment') }] : []),
  ];

  return (
    <div className="learn-page">
      <div className="learn-head">
        <div>
          <h1>{t('learn.heading')}</h1>
          <p>{t('learn.lead')}</p>
        </div>
        <div className="learn-head-actions">
          <Button variant="ghost" label={t('industry.title')} href="/apprendre/a-suivre" />
          <Button variant="ghost" label={t('sources.title')} href="/apprendre/ou-s-informer" />
          {member ? (
            <Button
              variant="secondary"
              label={t('learn.write.link')}
              href="/ecrire"
              icon={<Icon icon={EditIcon} />}
            />
          ) : null}
        </div>
      </div>

      {featured && !isPending ? <Featured article={featured} /> : null}

      <section
        aria-labelledby={browseId}
        data-refreshing={articles.isPlaceholderData || series.isPlaceholderData || undefined}
      >
        {/* Keeps the outline h1 > h2 > row titles; the chips already say what follows. */}
        <VisuallyHidden as="h2" id={browseId}>
          {t('learn.browse.label')}
        </VisuallyHidden>
        {isEmpty && !isFiltered ? null : (
          <div className="learn-bar">
            <FilterChips
              label={t('learn.angle.label')}
              chips={angles}
              value={search.type}
              onChange={(type) => {
                change('type', type);
              }}
            />
            {hasOtherFilter && !isEmpty ? (
              <Button
                variant="ghost"
                size="sm"
                label={t('learn.reset')}
                onClick={() => {
                  go({});
                }}
              />
            ) : null}
            <div className="learn-theme">
              <Selector
                label={t('learn.topic.label')}
                isLabelHidden
                hasClear
                width="100%"
                placeholder={t('learn.topic.any')}
                options={topicCodes.map((code) => ({ value: code, label: t(topicKey(code)) }))}
                value={search.topic ?? null}
                onChange={(value) => {
                  change(
                    'topic',
                    topicCodes.find((code) => code === value),
                  );
                }}
              />
            </div>
            {rows.length > 0 ? <ViewToggle value={view} onChange={setView} /> : null}
          </div>
        )}
        {isPending ? <LoadingState /> : null}
        {articlesFailed ? (
          <ErrorState error={articles.error} onRetry={() => void articles.refetch()} />
        ) : null}
        {seriesFailed ? (
          <ErrorState error={series.error} onRetry={() => void series.refetch()} />
        ) : null}
        {isEmpty && isFiltered ? (
          <EmptyState
            headingLevel={3}
            icon={BookIcon}
            title={t('learn.empty.title')}
            description={t('learn.empty.body')}
            actions={
              <Button
                variant="secondary"
                label={t('learn.reset')}
                onClick={() => {
                  go({});
                }}
              />
            }
          />
        ) : null}
        {isEmpty && !isFiltered && !featured ? (
          <EmptyState
            headingLevel={3}
            icon={BookIcon}
            title={t('learn.empty.none.title')}
            description={t('learn.empty.none.body')}
          />
        ) : null}
        {!isPending && rows.length + shownSeries.length > 0 ? (
          <ResultList view={view} label={t('learn.browse.label')}>
            {rows.map((item) => (
              <ArticleRow key={item.id} article={item} />
            ))}
            {shownSeries.map((item) => (
              <SeriesRow key={item.id} series={item} detail={details.byId.get(item.id)} />
            ))}
          </ResultList>
        ) : null}
        {articles.isError && articles.data ? (
          <ErrorState error={articles.error} onRetry={() => void articles.fetchNextPage()} />
        ) : null}
        {articles.hasNextPage || (!search.q && series.hasNextPage) ? (
          <div className="learn-more">
            <Button
              label={t('learn.more')}
              isLoading={articles.isFetchingNextPage || series.isFetchingNextPage}
              onClick={() => {
                if (articles.hasNextPage) void articles.fetchNextPage();
                if (!search.q && series.hasNextPage) void series.fetchNextPage();
              }}
            />
          </div>
        ) : null}
      </section>
    </div>
  );
}
