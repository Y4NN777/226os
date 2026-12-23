import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../api/http';
import type { components } from '../../api/schema';

/** One place where something happened. */
export type Notification = components['schemas']['Notification'];
/** One choice per kind. */
export type NotificationSettings = components['schemas']['NotificationSettings'];
export type NotificationKind = components['schemas']['NotificationKind'];

const root = ['notifications'] as const;
/** Cache key of the number on the bell. */
export const unreadKey = [...root, 'unread'] as const;
const listKey = [...root, 'list'] as const;
const settingsKey = [...root, 'settings'] as const;

/** Retries a network failure once; API answers (4xx, 5xx) are final. */
function retryOnce(failures: number, error: unknown): boolean {
  return failures < 1 && error instanceof ApiError && error.code === 'NETWORK';
}

/** How many lines are not read, for a member. Read again when the window comes back, after 30 seconds. */
export function useUnread(isMember: boolean) {
  return useQuery({
    queryKey: unreadKey,
    enabled: isMember,
    retry: false,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    queryFn: () => api.call(() => api.client.GET('/me/notifications/unread')),
  });
}

/** What happened, latest first. */
export function useNotifications(isMember: boolean) {
  return useInfiniteQuery({
    queryKey: listKey,
    enabled: isMember,
    retry: retryOnce,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      api.call(() =>
        api.client.GET('/me/notifications', {
          params: { query: pageParam ? { cursor: pageParam } : {} },
        }),
      ),
    getNextPageParam: (last) => last.next_cursor,
  });
}

function useReread() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: unreadKey }),
      queryClient.invalidateQueries({ queryKey: listKey }),
    ]);
}

/** Marks one line as read. */
export function useRead() {
  return useMutation({
    retry: false,
    mutationFn: (id: string) =>
      api.call(() =>
        api.client.POST('/me/notifications/{notificationId}/read', {
          params: { path: { notificationId: id } },
        }),
      ),
    onSuccess: useReread(),
  });
}

/** Marks everything as read up to a moment: what came since the page was read stays unread. */
export function useReadAll() {
  return useMutation({
    retry: false,
    mutationFn: (upTo: string) =>
      api.call(() => api.client.POST('/me/notifications/read', { body: { up_to: upTo } })),
    onSuccess: useReread(),
  });
}

/** What the member wants to be told. */
export function useNotificationSettings() {
  return useQuery({
    queryKey: settingsKey,
    retry: retryOnce,
    queryFn: () => api.call(() => api.client.GET('/me/notifications/settings')),
  });
}

/** Turns one kind on or off. */
export function useSetNotification() {
  const queryClient = useQueryClient();
  return useMutation({
    retry: false,
    mutationFn: ({ kind, on }: { kind: NotificationKind; on: boolean }) =>
      api.call(() => api.client.PATCH('/me/notifications/settings', { body: { [kind]: on } })),
    onSuccess: (settings) => {
      queryClient.setQueryData(settingsKey, settings);
    },
  });
}
