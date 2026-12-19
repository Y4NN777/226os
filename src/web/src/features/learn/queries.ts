import {
  queryOptions,
  useInfiniteQuery,
  useQueries,
  useQuery,
  keepPreviousData,
} from '@tanstack/react-query';
import { api, ApiError } from '../../api/http';
import type { components, operations } from '../../api/schema';
import type { LearnSearch } from './routeSearch';

/** Wire types of the Learn API, re-exported from the generated schema. */
export type ArticleSummary = components['schemas']['ArticleSummary'];
export type Article = components['schemas']['Article'];
export type SeriesSummary = components['schemas']['SeriesSummary'];
export type TrainingSeries = components['schemas']['TrainingSeries'];

type ArticleQuery = NonNullable<operations['listLearnArticles']['parameters']['query']>;
type SeriesQuery = NonNullable<operations['listTrainingSeries']['parameters']['query']>;

/** The URL filters listLearnArticles serves. */
export type ArticleFilters = Omit<ArticleQuery, 'cursor' | 'limit'>;
/** The URL filters listTrainingSeries serves: no text search, no type. */
export type SeriesFilters = Omit<SeriesQuery, 'cursor' | 'limit'>;

/** Only the set filters, so an unfiltered key is `{}` and two equal filter sets share a cache entry. */
export function seriesFilters(search: LearnSearch): SeriesFilters {
  return {
    ...(search.topic ? { topic: search.topic } : {}),
    ...(search.level ? { level: search.level } : {}),
    ...(search.lang ? { lang: search.lang } : {}),
  };
}

/** The article types listLearnArticles filters on. Any other angle is picked among the articles received. */
const contractTypes = [
  'article',
  'tutorial',
  'experiment',
] as const satisfies readonly components['schemas']['ArticleType'][];

/** Article filters of a search: like `seriesFilters`, plus `q` and a `type` the contract has. */
export function articleFilters(search: LearnSearch): ArticleFilters {
  const type = contractTypes.find((known) => known === search.type);
  return {
    ...(search.q ? { q: search.q } : {}),
    ...(type ? { type } : {}),
    ...seriesFilters(search),
  };
}

/** One key factory; every variable a query function reads is in its key. */
export const learnKeys = {
  articles: (filters: ArticleFilters) => ['learn', 'articles', filters] as const,
  article: (id: string) => ['learn', 'article', id] as const,
  seriesList: (filters: SeriesFilters) => ['learn', 'series', filters] as const,
  series: (id: string) => ['learn', 'series-detail', id] as const,
};

/** Retries a query once, and only when the request never reached the server (`NETWORK`). */
function retryOnce(failures: number, error: unknown): boolean {
  return failures < 1 && error instanceof ApiError && error.code === 'NETWORK';
}

/** A filter change is a new key, so the list starts again at the first page (no stale cursor). */
export function useArticleList(filters: ArticleFilters, enabled = true) {
  return useInfiniteQuery({
    queryKey: learnKeys.articles(filters),
    // The list on screen stays until the next one is there: no blank between two filters.
    placeholderData: keepPreviousData,
    enabled,
    retry: retryOnce,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const query = { ...filters, ...(pageParam === null ? {} : { cursor: pageParam }) };
      const page = await api.call(() => api.client.GET('/learn/articles', { params: { query } }));
      return { items: page.items, nextCursor: page.next_cursor, total: page.total };
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

/** Infinite, cursor-paged training series for the filters, with the same caching rules as `useArticleList`. Public. */
export function useSeriesList(filters: SeriesFilters, enabled = true) {
  return useInfiniteQuery({
    queryKey: learnKeys.seriesList(filters),
    // The list on screen stays until the next one is there: no blank between two filters.
    placeholderData: keepPreviousData,
    enabled,
    retry: retryOnce,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const query = { ...filters, ...(pageParam === null ? {} : { cursor: pageParam }) };
      const page = await api.call(() => api.client.GET('/learn/series', { params: { query } }));
      return { items: page.items, nextCursor: page.next_cursor, total: page.total };
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

/** Loads one article. Public; a 404 surfaces as an `ApiError`. */
export function useArticle(id: string) {
  return useQuery({
    queryKey: learnKeys.article(id),
    retry: retryOnce,
    queryFn: () =>
      api.call(() =>
        api.client.GET('/learn/articles/{articleId}', { params: { path: { articleId: id } } }),
      ),
  });
}

const seriesQuery = (id: string) =>
  queryOptions({
    queryKey: learnKeys.series(id),
    retry: retryOnce,
    queryFn: () =>
      api.call(() =>
        api.client.GET('/learn/series/{seriesId}', { params: { path: { seriesId: id } } }),
      ),
  });

/** Loads one series with its steps. Public. */
export function useSeries(id: string) {
  return useQuery(seriesQuery(id));
}

/**
 * The steps of several series at once: a series summary does not carry them. A series that fails to load is
 * simply missing, the page shows it without its steps.
 */
export function useSeriesDetails(ids: readonly string[]) {
  const unique = [...new Set(ids)];
  return useQueries({
    queries: unique.map(seriesQuery),
    combine: (results) => ({
      pending: new Set(unique.filter((_, index) => results[index]?.isPending)),
      byId: new Map(results.flatMap(({ data }) => (data ? [[data.id, data] as const] : []))),
    }),
  });
}
