import { useInfiniteQuery, useMutation, useQuery, keepPreviousData } from '@tanstack/react-query';
import { api, ApiError } from '../../api/http';
import type { components } from '../../api/schema';
import { knownNeeds, needs, type Need } from './needs';
import { categoriesOf, listQuery, type Resource } from './region';
import type { DiscoverSearch } from './routeSearch';

/** One key factory; every variable a query function reads is in its key. */
export const resourceKeys = {
  list: (search: DiscoverSearch) => ['resources', 'list', search] as const,
  detail: (id: string) => ['resources', 'detail', id] as const,
  sources: (id: string) => ['resources', 'sources', id] as const,
};

/** One automatic retry for a dropped connection; any other failure waits for the retry button. */
function retryOnce(failures: number, error: unknown): boolean {
  return failures < 1 && error instanceof ApiError && error.code === 'NETWORK';
}

/** The contract's `country` is form style without explode: `country=BF,CI`, never repeated. */
const commaArrays = { array: { style: 'form', explode: false } } as const;

/** Where the next page starts, one entry for each category still holding results. */
type PageParam = readonly { category: string | undefined; cursor: string | null }[];

function firstPage(search: DiscoverSearch): PageParam {
  return categoriesOf(search).map((category) => ({ category, cursor: null }));
}

function bySort(sort: DiscoverSearch['sort']) {
  return (a: Resource, b: Resource) =>
    (sort === 'verified'
      ? (b.last_verified_at ?? '').localeCompare(a.last_verified_at ?? '')
      : 0) || a.name.localeCompare(b.name);
}

/**
 * Cursor pages of the catalogue; every filter runs on the server. A need groups several categories and the API takes
 * one at a time, so its page is one request each, put back in order; the total is the sum.
 */
export function useResourceList(search: DiscoverSearch) {
  return useInfiniteQuery({
    queryKey: resourceKeys.list(search),
    // The list on screen stays until the next one is there: no blank between two filters.
    placeholderData: keepPreviousData,
    retry: retryOnce,
    initialPageParam: firstPage(search),
    queryFn: async ({ pageParam }) => {
      const pages = await Promise.all(
        pageParam.map(async ({ category, cursor }) => {
          const query = {
            ...listQuery(search, category),
            ...(cursor === null ? {} : { cursor }),
          };
          const page = await api.call(() =>
            api.client.GET('/resources', { params: { query }, querySerializer: commaArrays }),
          );
          return { category, ...page };
        }),
      );
      const items = pages.flatMap((page) => page.items);
      return {
        items: pages.length > 1 ? items.sort(bySort(search.sort)) : items,
        next: pages.flatMap(({ category, next_cursor }) =>
          next_cursor === null ? [] : [{ category, cursor: next_cursor }],
        ),
        total: pages.reduce((sum, page) => sum + page.total, 0),
      };
    },
    getNextPageParam: (last): PageParam | null => (last.next.length > 0 ? last.next : null),
  });
}

/**
 * The needs that hold an entry in the chosen place, whatever else is filtered, so a chip never leads to nothing. A
 * catalogue longer than one page cannot prove a need empty: all of them are then offered.
 */
export function useKnownNeeds({ region, country }: DiscoverSearch): readonly Need[] {
  const place = { ...(region ? { region } : {}), ...(country ? { country } : {}) };
  const { data } = useResourceList(place);
  const first = data?.pages[0];
  if (!first) return [];
  if (first.next.length > 0) return needs;
  return knownNeeds(first.items.map((item) => item.category));
}

/** Loads one resource. Public; a 404 surfaces as an `ApiError`. */
export function useResource(id: string) {
  return useQuery({
    queryKey: resourceKeys.detail(id),
    retry: retryOnce,
    queryFn: () =>
      api.call(() =>
        api.client.GET('/resources/{resourceId}', { params: { path: { resourceId: id } } }),
      ),
  });
}

/** Loads the sources that back a resource's facts, each with its own verification status. Public. */
export function useResourceSources(id: string) {
  return useQuery({
    queryKey: resourceKeys.sources(id),
    retry: retryOnce,
    queryFn: () =>
      api.call(() =>
        api.client.GET('/resources/{resourceId}/sources', { params: { path: { resourceId: id } } }),
      ),
  });
}

/** What a member sends to report an error in an entry. */
export type ErrorReportCreate = components['schemas']['ErrorReportCreate'];

/** Members only; the CSRF header comes from the shared client. Nothing cached changes. */
export function useCreateErrorReport(resourceId: string) {
  return useMutation({
    mutationFn: (body: ErrorReportCreate) =>
      api.call(() =>
        api.client.POST('/resources/{resourceId}/error-reports', {
          params: { path: { resourceId } },
          body,
        }),
      ),
  });
}
