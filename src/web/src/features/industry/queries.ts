import { useInfiniteQuery } from '@tanstack/react-query';
import { api, ApiError } from '../../api/http';
import type { components } from '../../api/schema';

/** A post published elsewhere: its title, address, source and licence, never its text. */
export type IndustryLink = components['schemas']['IndustryLink'];
/** What a link or a reading is about. The contract owns the list; a theme may have nothing to show. */
export type IndustryTheme = components['schemas']['IndustryTheme'];

/** Retries a network failure once; API answers (4xx, 5xx) are final. */
function retryOnce(failures: number, error: unknown): boolean {
  return failures < 1 && error instanceof ApiError && error.code === 'NETWORK';
}

/** Recent links of « À suivre », newest first, of one theme or of all. An empty list is normal: the feed may be off. */
export function useIndustryLinks(theme?: IndustryTheme) {
  return useInfiniteQuery({
    queryKey: ['industry', 'links', theme ?? 'all'],
    retry: retryOnce,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      api.call(() =>
        api.client.GET('/learn/industry-links', {
          params: {
            query: { ...(theme ? { theme } : {}), ...(pageParam ? { cursor: pageParam } : {}) },
          },
        }),
      ),
    getNextPageParam: (last) => last.next_cursor,
  });
}
