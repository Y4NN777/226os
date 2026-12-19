import { useInfiniteQuery, keepPreviousData } from '@tanstack/react-query';
import { api, ApiError } from '../../api/http';
import type { components } from '../../api/schema';
import type { ConnectSearch } from './routeSearch';

/** A member as the directory lists them, with only the fields they show. */
export type ProfileSummary = components['schemas']['ProfileSummary'];
/** A public GitHub profile imported from committers.top, without an account here (ADR-0016). */
export type ExternalDeveloper = components['schemas']['ExternalDeveloper'];

/** Key root `profiles`; the filters are part of the key, so each filter set caches apart. */
export const connectKeys = {
  list: (filters: ConnectSearch) => ['profiles', 'list', filters] as const,
};

/** Retries a network failure once; API answers (4xx, 5xx) are final. */
function retryOnce(failures: number, error: unknown): boolean {
  return failures < 1 && error instanceof ApiError && error.code === 'NETWORK';
}

/**
 * The profile directory, paged by cursor. Each page carries members (`items`) and GitHub
 * developers (`external`, empty when the server sends none); `next_cursor` ends the list.
 */
export function useProfileDirectory(filters: ConnectSearch) {
  return useInfiniteQuery({
    queryKey: connectKeys.list(filters),
    // The list on screen stays until the next one is there: no blank between two filters.
    placeholderData: keepPreviousData,
    retry: retryOnce,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const query = { ...filters, ...(pageParam === null ? {} : { cursor: pageParam }) };
      const page = await api.call(() => api.client.GET('/profiles', { params: { query } }));
      return { items: page.items, external: page.external ?? [], nextCursor: page.next_cursor };
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}
