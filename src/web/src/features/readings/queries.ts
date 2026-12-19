import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
  keepPreviousData,
} from '@tanstack/react-query';
import { api, ApiError } from '../../api/http';
import type { components } from '../../api/schema';
import { useIdempotencyKey } from '../learn/idempotency';

/** A page a member recommends in their own words. The server never opened it, so nothing here vouches for it. */
export type SharedReading = components['schemas']['SharedReading'];
/** What a member types to recommend a page. The server cleans the address and checks every length again. */
export type ReadingDraft = components['schemas']['SharedReadingCreate'];
type Theme = components['schemas']['IndustryTheme'];

const root = ['readings'] as const;

/** Retries a network failure once; API answers (4xx, 5xx) are final. */
function retryOnce(failures: number, error: unknown): boolean {
  return failures < 1 && error instanceof ApiError && error.code === 'NETWORK';
}

/** The pages members recommend, newest first, of one theme or of all. */
export function useReadings(theme?: Theme) {
  return useInfiniteQuery({
    queryKey: [...root, theme ?? 'all'],
    // The list on screen stays until the next one is there: no blank between two filters.
    placeholderData: keepPreviousData,
    retry: retryOnce,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      api.call(() =>
        api.client.GET('/learn/readings', {
          params: {
            query: { ...(theme ? { theme } : {}), ...(pageParam ? { cursor: pageParam } : {}) },
          },
        }),
      ),
    getNextPageParam: (last) => last.next_cursor,
  });
}

/** Shares a page: one key per submission, so a retry after a cut connection never shares twice. */
export function useShareReading() {
  const queryClient = useQueryClient();
  const { keyFor, settle } = useIdempotencyKey();
  return useMutation({
    retry: false,
    mutationFn: (draft: ReadingDraft) => {
      const key = keyFor(draft);
      return api.call(() =>
        api.client.POST('/learn/readings', {
          body: draft,
          params: { header: { 'Idempotency-Key': key } },
        }),
      );
    },
    onSuccess: () => {
      settle();
      return queryClient.invalidateQueries({ queryKey: root });
    },
  });
}

/** Takes back one of the member's own. */
export function useRemoveReading() {
  const queryClient = useQueryClient();
  return useMutation({
    retry: false,
    mutationFn: (readingId: string) =>
      api.call(() =>
        api.client.DELETE('/learn/readings/{readingId}', { params: { path: { readingId } } }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: root }),
  });
}
