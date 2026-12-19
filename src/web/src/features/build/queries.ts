import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  keepPreviousData,
} from '@tanstack/react-query';
import { api, ApiError } from '../../api/http';
import type { components } from '../../api/schema';
import { collabKeys } from '../collab/queries';
import { useIdempotencyKey } from '../solve/idempotency';
import type { BuildSearch } from './routeSearch';

/** Wire types of the projects API, re-exported from the generated schema. */
export type Project = components['schemas']['Project'];
/** What a member sends to publish a project. */
export type ProjectCreate = components['schemas']['ProjectCreate'];
/** The fields of a project its owner changes; the others stay. */
export type ProjectUpdate = components['schemas']['ProjectUpdate'];
/** A request for help on a project. */
export type Need = components['schemas']['ContributionNeed'];
/** What an owner sends to ask for help. */
export type NeedCreate = components['schemas']['NeedCreate'];
/** An offer of help on a need, seen by its author and the owner of the project. */
export type Application = components['schemas']['Application'];
/** Where an offer of help stands. */
export type ApplicationStatus = components['schemas']['ApplicationStatus'];

/** The list filters the contract serves, as the address holds them. Empty means no filter. */
export type ProjectFilters = BuildSearch;

/** One key factory; every variable a query function reads is in its key. */
export const buildKeys = {
  /** Prefix of every list key: invalidating it refreshes every filtered list too. */
  list: ['projects', 'list'] as const,
  listOf: (filters: ProjectFilters) => ['projects', 'list', filters] as const,
  ownedBy: (username: string) => ['projects', 'list', 'owner', username] as const,
  detail: (id: string) => ['projects', 'detail', id] as const,
  needs: (id: string) => ['projects', 'needs', id] as const,
  applications: (id: string) => ['projects', 'applications', id] as const,
};

/** Retries a query once, and only when the request never reached the server (`NETWORK`). */
function retryOnce(failures: number, error: unknown): boolean {
  return failures < 1 && error instanceof ApiError && error.code === 'NETWORK';
}

/**
 * Infinite, cursor-paged project list. Only the filters that are set are sent (`open` becomes `open_needs`).
 * Each filter combination has its own cache entry. Public: it works signed out.
 */
export function useProjectList(filters: ProjectFilters = {}) {
  return useInfiniteQuery({
    queryKey: buildKeys.listOf(filters),
    // The list on screen stays until the next one is there: no blank between two filters.
    placeholderData: keepPreviousData,
    retry: retryOnce,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const query = {
        ...(filters.q ? { q: filters.q } : {}),
        ...(filters.open ? { open_needs: true } : {}),
        ...(filters.stage ? { stage: filters.stage } : {}),
        ...(filters.country ? { country: filters.country } : {}),
        ...(filters.skill ? { skill: filters.skill } : {}),
        ...(filters.technology ? { technology: filters.technology } : {}),
        ...(filters.sort ? { sort: filters.sort } : {}),
        ...(pageParam === null ? {} : { cursor: pageParam }),
      };
      const page = await api.call(() => api.client.GET('/projects', { params: { query } }));
      return { items: page.items, nextCursor: page.next_cursor, total: page.total };
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

/** The projects a member owns (profile tab). A hidden profile answers an empty page. */
export function useOwnedProjects(username: string, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: buildKeys.ownedBy(username),
    enabled,
    retry: retryOnce,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const query = { owner: username, ...(pageParam === null ? {} : { cursor: pageParam }) };
      const page = await api.call(() => api.client.GET('/projects', { params: { query } }));
      return { items: page.items, nextCursor: page.next_cursor, total: page.total };
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

/** Loads one project. Public; invalidated by `useCreateNeed` and replaced by `useUpdateProject`. */
export function useProject(id: string) {
  return useQuery({
    queryKey: buildKeys.detail(id),
    retry: retryOnce,
    queryFn: () =>
      api.call(() =>
        api.client.GET('/projects/{projectId}', { params: { path: { projectId: id } } }),
      ),
  });
}

/** Infinite, cursor-paged contribution needs of a project. Public. */
export function useNeeds(id: string) {
  return useInfiniteQuery({
    queryKey: buildKeys.needs(id),
    retry: retryOnce,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const query = pageParam === null ? {} : { cursor: pageParam };
      const page = await api.call(() =>
        api.client.GET('/projects/{projectId}/contribution-needs', {
          params: { path: { projectId: id }, query },
        }),
      );
      return { items: page.items, nextCursor: page.next_cursor };
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

/** Only mounted for the project owner: a third party never asks, so nothing can leak. */
export function useApplications(id: string) {
  return useInfiniteQuery({
    queryKey: buildKeys.applications(id),
    retry: retryOnce,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const query = pageParam === null ? {} : { cursor: pageParam };
      const page = await api.call(() =>
        api.client.GET('/projects/{projectId}/applications', {
          params: { path: { projectId: id }, query },
        }),
      );
      return { items: page.items, nextCursor: page.next_cursor };
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

const APPLICATION_PATH =
  /^\/api\/v1\/applications\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/** The id in a Location header, only when it points at `path` of this very API (same origin). */
function idFromLocation(location: string | null, path: RegExp): string | undefined {
  if (location === null) return undefined;
  try {
    const url = new URL(location, globalThis.location.origin);
    if (url.origin !== globalThis.location.origin) return undefined;
    return path.exec(url.pathname)?.[1];
  } catch {
    return undefined;
  }
}

const PROJECT_PATH =
  /^\/api\/v1\/projects\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/** The project id in a Location header, or undefined when it is missing or not a project of this API. */
function projectIdOf(location: string | null): string | undefined {
  return idFromLocation(location, PROJECT_PATH);
}

/**
 * POST /projects with one Idempotency-Key per submission, kept across retries (a 503 from GitHub
 * is retried with the same key). A replay too large for the store answers 201 with
 * `Idempotency-Body-Omitted: true` and no body: the id then comes from `Location`.
 */
export function useCreateProject() {
  const queryClient = useQueryClient();
  const { keyFor, settle } = useIdempotencyKey();
  return useMutation({
    mutationFn: async (body: ProjectCreate): Promise<{ id: string }> => {
      const key = keyFor(body);
      let response: Response | undefined;
      const project = await api.call(async () => {
        const result = await api.client.POST('/projects', {
          body,
          params: { header: { 'Idempotency-Key': key } },
        });
        response = result.response;
        return result;
      });
      settle();
      if (response?.headers.get('Idempotency-Body-Omitted') !== 'true') return { id: project.id };
      const id = projectIdOf(response.headers.get('Location'));
      if (id === undefined) throw new ApiError({ status: response.status, code: 'UNKNOWN' });
      return { id };
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: buildKeys.list }),
  });
}

/**
 * Edits a project. On success, the returned project replaces the cached detail and every list is invalidated, since
 * the edit can change what a list shows or filters on. Owner only.
 */
export function useUpdateProject(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ProjectUpdate) =>
      api.call(() =>
        api.client.PATCH('/projects/{projectId}', { params: { path: { projectId } }, body }),
      ),
    onSuccess: (project) => {
      queryClient.setQueryData(buildKeys.detail(projectId), project);
      return queryClient.invalidateQueries({ queryKey: buildKeys.list });
    },
  });
}

/**
 * Adds a contribution need, with one Idempotency-Key per submission kept across retries. The key is released only
 * on success. On success, refetches what shows or counts the needs of the project.
 */
export function useCreateNeed() {
  const queryClient = useQueryClient();
  const { keyFor, settle } = useIdempotencyKey();
  return useMutation({
    mutationFn: ({ projectId, body }: { projectId: string; body: NeedCreate }) => {
      const key = keyFor(body);
      return api.call(() =>
        api.client.POST('/projects/{projectId}/contribution-needs', {
          params: { path: { projectId }, header: { 'Idempotency-Key': key } },
          body,
        }),
      );
    },
    onSuccess: (_need, { projectId }) => {
      settle();
      return refreshNeeds(queryClient, projectId);
    },
  });
}

/** What shows a need or counts it: the needs, the project, every list, and the channel of the need. */
function refreshNeeds(queryClient: QueryClient, projectId: string) {
  return Promise.all(
    [
      buildKeys.needs(projectId),
      buildKeys.detail(projectId),
      buildKeys.list,
      collabKeys.channels(projectId),
    ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
  );
}

/** Closes a need (`filled`) or opens it again. Owner only; setting the same state twice is harmless. */
export function useSetNeedStatus(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ needId, status }: { needId: string; status: 'open' | 'filled' }) =>
      api.call(() =>
        api.client.PATCH('/contribution-needs/{needId}', {
          params: { path: { needId } },
          body: { status },
        }),
      ),
    onSuccess: () => refreshNeeds(queryClient, projectId),
  });
}

/**
 * Applies to a need with a message, under the same Idempotency-Key contract as `useCreateProject`. Resolves to the
 * application id, or null when a replay omitted both the body and a usable Location. Caches nothing; the owner's list
 * is read by `useApplications`.
 */
export function useCreateApplication(needId: string) {
  const { keyFor, settle } = useIdempotencyKey();
  return useMutation({
    // `id` is null when a replay omitted the body and Location is missing or foreign: the
    // application exists, but there is nothing safe to withdraw by.
    mutationFn: async (message: string): Promise<{ id: string | null }> => {
      const body = { message };
      const key = keyFor(body);
      let response: Response | undefined;
      const created = await api.call(async () => {
        const result = await api.client.POST('/contribution-needs/{needId}/applications', {
          params: { path: { needId }, header: { 'Idempotency-Key': key } },
          body,
        });
        response = result.response;
        return result;
      });
      settle();
      if (response?.headers.get('Idempotency-Body-Omitted') !== 'true') return { id: created.id };
      return { id: idFromLocation(response.headers.get('Location'), APPLICATION_PATH) ?? null };
    },
  });
}

/**
 * Moves an application to `accepted`, `declined` or `withdrawn`, then refetches the applications whether it
 * succeeded or not, so the list never keeps a stale status after a conflict.
 */
export function useDecideApplication(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'accepted' | 'declined' | 'withdrawn' }) =>
      api.call(() =>
        api.client.PATCH('/applications/{applicationId}', {
          params: { path: { applicationId: id } },
          body: { status },
        }),
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: buildKeys.applications(projectId) }),
  });
}
