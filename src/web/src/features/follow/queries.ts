import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../api/http';
import type { components } from '../../api/schema';

/** One line of what the member follows: a project or a person. */
export type Follow = components['schemas']['Follow'];
/** What a follow is about. */
export type FollowKind = components['schemas']['FollowKind'];
/** What can be followed: a project by its id, a person by their username. */
export interface FollowTarget {
  kind: FollowKind;
  ref: string;
}

const listRoot = ['follows', 'list'] as const;
const stateKey = ({ kind, ref }: FollowTarget) => ['follows', 'state', kind, ref] as const;

/** Retries a network failure once; API answers (4xx, 5xx) are final. */
function retryOnce(failures: number, error: unknown): boolean {
  return failures < 1 && error instanceof ApiError && error.code === 'NETWORK';
}

/** Whether the member follows it and, for a project, how many do. Never asked for a visitor. */
export function useFollowState(target: FollowTarget, isMember: boolean) {
  const { kind, ref } = target;
  return useQuery({
    queryKey: stateKey(target),
    enabled: isMember,
    retry: retryOnce,
    queryFn: () =>
      api.call(() =>
        kind === 'project'
          ? api.client.GET('/projects/{projectId}/follow', { params: { path: { projectId: ref } } })
          : api.client.GET('/profiles/{username}/follow', { params: { path: { username: ref } } }),
      ),
  });
}

/** Follows or stops following. Saying it twice changes nothing, so the state is simply read again. */
export function useSetFollow(target: FollowTarget) {
  const queryClient = useQueryClient();
  const { kind, ref } = target;
  return useMutation({
    retry: false,
    mutationFn: (follow: boolean) =>
      api.call(() => {
        if (kind === 'project') {
          const params = { path: { projectId: ref } };
          return follow
            ? api.client.PUT('/projects/{projectId}/follow', { params })
            : api.client.DELETE('/projects/{projectId}/follow', { params });
        }
        const params = { path: { username: ref } };
        return follow
          ? api.client.PUT('/profiles/{username}/follow', { params })
          : api.client.DELETE('/profiles/{username}/follow', { params });
      }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: stateKey(target) }),
        queryClient.invalidateQueries({ queryKey: listRoot }),
      ]),
  });
}

/** What the member follows, latest first, one kind at a time. */
export function useFollows(kind: FollowKind, isMember: boolean) {
  return useInfiniteQuery({
    queryKey: [...listRoot, kind],
    enabled: isMember,
    retry: retryOnce,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      api.call(() =>
        api.client.GET('/me/follows', {
          params: { query: { kind, ...(pageParam ? { cursor: pageParam } : {}) } },
        }),
      ),
    getNextPageParam: (last) => last.next_cursor,
  });
}
