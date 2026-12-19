import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../api/http';
import type { components } from '../../api/schema';
import { useIdempotencyKey } from '../solve/idempotency';

export type Channel = components['schemas']['Channel'];
export type Audience = components['schemas']['ChannelAudience'];
export type ChannelMessage = components['schemas']['ChannelMessage'];
export type ProjectMember = components['schemas']['ProjectMember'];

/** How often an open channel looks for new messages, in milliseconds. TanStack Query stops it while the tab is hidden. */
const MESSAGE_REFRESH = 15_000;

/** One key factory. Everything about a project's team sits under one prefix, so joining or leaving refreshes it all. */
export const collabKeys = {
  project: (projectId: string) => ['collab', projectId] as const,
  channels: (projectId: string) => ['collab', projectId, 'channels'] as const,
  members: (projectId: string) => ['collab', projectId, 'members'] as const,
  messages: (projectId: string, channelId: string) =>
    ['collab', projectId, 'messages', channelId] as const,
};

function retryOnce(failures: number, error: unknown): boolean {
  return failures < 1 && error instanceof ApiError && error.code === 'NETWORK';
}

/** The channels the caller may read; the server leaves the others out (ADR-0017). Works signed out. */
export function useChannels(projectId: string) {
  return useQuery({
    queryKey: collabKeys.channels(projectId),
    retry: retryOnce,
    queryFn: () =>
      api.call(() =>
        api.client.GET('/projects/{projectId}/channels', { params: { path: { projectId } } }),
      ),
  });
}

/** Cursor-paged messages, newest page first, refreshed while the channel is open. */
export function useMessages(projectId: string, channelId: string) {
  return useInfiniteQuery({
    queryKey: collabKeys.messages(projectId, channelId),
    retry: retryOnce,
    refetchInterval: MESSAGE_REFRESH,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const query = pageParam === null ? {} : { cursor: pageParam };
      const page = await api.call(() =>
        api.client.GET('/channels/{channelId}/messages', {
          params: { path: { channelId }, query },
        }),
      );
      return { items: page.items, nextCursor: page.next_cursor };
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

/** The team. A member who chose not to be listed is only returned to the team itself. */
export function useMembers(projectId: string) {
  return useQuery({
    queryKey: collabKeys.members(projectId),
    retry: retryOnce,
    queryFn: () =>
      api.call(() =>
        api.client.GET('/projects/{projectId}/members', { params: { path: { projectId } } }),
      ),
  });
}

/** Sends a message; a retry of the same text reuses its Idempotency-Key, so it is never written twice. */
export function useSendMessage(projectId: string, channelId: string) {
  const queryClient = useQueryClient();
  const { keyFor, settle } = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: string) =>
      api.call(() =>
        api.client.POST('/channels/{channelId}/messages', {
          params: {
            path: { channelId },
            header: { 'Idempotency-Key': keyFor({ channelId, body }) },
          },
          body: { body },
        }),
      ),
    onSuccess: () => {
      settle();
      return queryClient.invalidateQueries({ queryKey: collabKeys.messages(projectId, channelId) });
    },
  });
}

export function useRemoveMessage(projectId: string, channelId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (messageId: string) =>
      api.call(() =>
        api.client.DELETE('/channel-messages/{messageId}', { params: { path: { messageId } } }),
      ),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: collabKeys.messages(projectId, channelId) }),
  });
}

export function useCreateChannel(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: components['schemas']['ChannelCreate']) =>
      api.call(() =>
        api.client.POST('/projects/{projectId}/channels', {
          params: { path: { projectId } },
          body,
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: collabKeys.channels(projectId) }),
  });
}

export function useUpdateChannel(projectId: string, channelId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: components['schemas']['ChannelUpdate']) =>
      api.call(() =>
        api.client.PATCH('/channels/{channelId}', { params: { path: { channelId } }, body }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: collabKeys.channels(projectId) }),
  });
}

/** The member's own choice to appear in the team for people outside it. */
export function useSetListed(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (listed: boolean) =>
      api.call(() =>
        api.client.PATCH('/projects/{projectId}/members/me', {
          params: { path: { projectId } },
          body: { listed },
        }),
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: collabKeys.members(projectId) }),
  });
}

/** Leaves the team, or removes someone from it. What the person may read changes with it, so everything refreshes. */
export function useRemoveMember(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (username: string) =>
      api.call(() =>
        api.client.DELETE('/projects/{projectId}/members/{username}', {
          params: { path: { projectId, username } },
        }),
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: collabKeys.project(projectId) }),
  });
}
