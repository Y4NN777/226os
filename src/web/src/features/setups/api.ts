import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../api/http';
import type { components } from '../../api/schema';
import { useIdempotencyKey } from '../solve/idempotency';
import type { Setup, SetupCreate, SetupFilters, SetupUpdate } from './types';

const setupKeys = {
  all: ['setups'] as const,
  list: (filters: SetupFilters) => ['setups', 'list', filters] as const,
  detail: (id: string) => ['setups', 'detail', id] as const,
};

/** Retries once, and only when the request never reached the server. */
function retryOnce(failures: number, error: unknown): boolean {
  return failures < 1 && error instanceof ApiError && error.code === 'NETWORK';
}

/** The setups that match the filters, newest first, paged by cursor. Public. */
export function useSetups(filters: SetupFilters) {
  return useInfiniteQuery({
    queryKey: setupKeys.list(filters),
    retry: retryOnce,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const query = { ...filters, ...(pageParam === null ? {} : { cursor: pageParam }) };
      return api.call(() => api.client.GET('/setups', { params: { query } }));
    },
    getNextPageParam: (last) => last.next_cursor,
  });
}

/** One setup with its files. Public. */
export function useSetup(id: string) {
  return useQuery({
    queryKey: setupKeys.detail(id),
    retry: retryOnce,
    queryFn: () =>
      api.call(() => api.client.GET('/setups/{setupId}', { params: { path: { setupId: id } } })),
  });
}

const SETUP_PATH =
  /^\/api\/v1\/setups\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/** The id in a Location header, only when it points at a setup of this very API. */
function idOf(location: string | null): string | undefined {
  if (location === null || !URL.canParse(location, globalThis.location.origin)) return undefined;
  const url = new URL(location, globalThis.location.origin);
  return url.origin === globalThis.location.origin ? SETUP_PATH.exec(url.pathname)?.[1] : undefined;
}

/**
 * Publishes a setup, with one Idempotency-Key per submission kept across retries: publishing again after a lost answer
 * never makes two. A replay may come without a body, since a setup can be large: the id is then read in `Location`.
 */
export function useCreateSetup() {
  const queryClient = useQueryClient();
  const { keyFor, settle } = useIdempotencyKey();
  return useMutation({
    retry: false,
    mutationFn: async (body: SetupCreate): Promise<{ id: string }> => {
      const key = keyFor(body);
      let response: Response | undefined;
      const setup = await api.call(async () => {
        const result = await api.client.POST('/setups', {
          body,
          params: { header: { 'Idempotency-Key': key } },
        });
        response = result.response;
        return result;
      });
      settle();
      if (response?.headers.get('Idempotency-Body-Omitted') !== 'true') return { id: setup.id };
      const id = idOf(response.headers.get('Location'));
      if (id === undefined) throw new ApiError({ status: response.status, code: 'UNKNOWN' });
      return { id };
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: setupKeys.all }),
  });
}

/** Changes a setup of the signed-in member; its page and every list then show the answer of the server. */
export function useUpdateSetup(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    retry: false,
    mutationFn: (body: SetupUpdate): Promise<Setup> =>
      api.call(() =>
        api.client.PATCH('/setups/{setupId}', { params: { path: { setupId: id } }, body }),
      ),
    onSuccess: (setup) => {
      queryClient.setQueryData(setupKeys.detail(id), setup);
      return queryClient.invalidateQueries({ queryKey: ['setups', 'list'] });
    },
  });
}

/** Removes a setup of the signed-in member. The page leaves right after, so its own copy is not read again. */
export function useRemoveSetup(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    retry: false,
    mutationFn: () =>
      api.call(() => api.client.DELETE('/setups/{setupId}', { params: { path: { setupId: id } } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['setups', 'list'] }),
  });
}

/** Reports a setup to the moderation. */
export function reportSetup(id: string, body: components['schemas']['ContentReportCreate']) {
  return api.call(() =>
    api.client.POST('/setups/{setupId}/reports', { params: { path: { setupId: id } }, body }),
  );
}
