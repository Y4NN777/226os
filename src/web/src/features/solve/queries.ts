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
import type { SolveSearch } from './routeSearch';

/** Wire types of the questions API, re-exported from the generated schema so the feature never imports it directly. */
export type Question = components['schemas']['Question'];
export type Answer = components['schemas']['Answer'];
export type QuestionCreate = components['schemas']['QuestionCreate'];
export type QuestionUpdate = components['schemas']['QuestionUpdate'];
export type AnswerCreate = components['schemas']['AnswerCreate'];
export type VoteState = components['schemas']['VoteState'];
export type ViewerVote = components['schemas']['ViewerVote'];
export type VoteTarget = components['schemas']['VoteTargetType'];

/** One key factory; every variable a query function reads is in its key. */
export const solveKeys = {
  list: (search: SolveSearch) => ['questions', 'list', search] as const,
  detail: (id: string) => ['questions', 'detail', id] as const,
  answers: (id: string) => ['questions', 'answers', id] as const,
  interactions: ['questions', 'interactions'] as const,
};

/** Retries a query once, and only when the request never reached the server (`NETWORK`); API errors are final. */
function retryOnce(failures: number, error: unknown): boolean {
  return failures < 1 && error instanceof ApiError && error.code === 'NETWORK';
}

/**
 * Infinite, cursor-paged question list for the URL filters. Only the filters that are set are sent. The cache
 * key holds the whole search, so each filter combination has its own pages. Public: it works signed out.
 * Each page carries `total`, the count over all pages.
 */
export function useQuestionList(search: SolveSearch) {
  return useInfiniteQuery({
    queryKey: solveKeys.list(search),
    // The list on screen stays until the next one is there: no blank between two filters.
    placeholderData: keepPreviousData,
    retry: retryOnce,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const query = {
        ...(search.q ? { q: search.q } : {}),
        ...(search.tag ? { tag: search.tag } : {}),
        ...(search.state ? { state: search.state } : {}),
        ...(search.sort ? { sort: search.sort } : {}),
        ...(pageParam === null ? {} : { cursor: pageParam }),
      };
      const page = await api.call(() => api.client.GET('/questions', { params: { query } }));
      return { items: page.items, nextCursor: page.next_cursor, total: page.total };
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

/** A member's questions on the profile: the ones they asked (`author`) or answered (`answers_by`). */
export function useMemberQuestions(
  kind: 'author' | 'answers_by',
  username: string,
  enabled: boolean,
) {
  return useInfiniteQuery({
    queryKey: ['questions', 'list', 'member', kind, username] as const,
    enabled,
    retry: retryOnce,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const query = { [kind]: username, ...(pageParam === null ? {} : { cursor: pageParam }) };
      const page = await api.call(() => api.client.GET('/questions', { params: { query } }));
      return { items: page.items, nextCursor: page.next_cursor, total: page.total };
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

/** The question and the ETag it came with, which an edit must send back in If-Match. */
export interface QuestionWithTag {
  question: Question;
  etag: string | null;
}

/** Loads one question with its ETag. Public; a 404 surfaces as an `ApiError`. Replaced by `useUpdateQuestion`. */
export function useQuestion(id: string) {
  return useQuery({
    queryKey: solveKeys.detail(id),
    retry: retryOnce,
    queryFn: async (): Promise<QuestionWithTag> => {
      let etag: string | null = null;
      const question = await api.call(async () => {
        const result = await api.client.GET('/questions/{questionId}', {
          params: { path: { questionId: id } },
        });
        etag = result.response.headers.get('ETag');
        return result;
      });
      return { question, etag };
    },
  });
}

/** Answers per page: the contract's maximum for listAnswers. */
export const ANSWERS_PAGE = 50;

/** Infinite, cursor-paged answers of a question, `ANSWERS_PAGE` at a time. Public, like the question itself. */
export function useAnswers(id: string) {
  return useInfiniteQuery({
    queryKey: solveKeys.answers(id),
    retry: retryOnce,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      // The contract's largest page: a question with up to 50 answers has one page, so a vote between pages cannot
      // move an answer past a page boundary.
      const query =
        pageParam === null ? { limit: ANSWERS_PAGE } : { limit: ANSWERS_PAGE, cursor: pageParam };
      const page = await api.call(() =>
        api.client.GET('/questions/{questionId}/answers', {
          params: { path: { questionId: id }, query },
        }),
      );
      return { items: page.items, nextCursor: page.next_cursor };
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

/**
 * Posts a question. The caller owns `key` (Idempotency-Key) and must reuse it when retrying the same submit, so a
 * double click or a lost response cannot create two questions. Needs a session; caches nothing, the caller navigates.
 */
export function useCreateQuestion() {
  return useMutation({
    mutationFn: ({ body, key }: { body: QuestionCreate; key: string }) =>
      api.call(() =>
        api.client.POST('/questions', { params: { header: { 'Idempotency-Key': key } }, body }),
      ),
  });
}

/**
 * Posts an answer, with the same Idempotency-Key contract as `useCreateQuestion`. On success, refetches the answers
 * and the question (its answer count and solve state change).
 */
export function useCreateAnswer(questionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ body, key }: { body: AnswerCreate; key: string }) =>
      api.call(() =>
        api.client.POST('/questions/{questionId}/answers', {
          params: { path: { questionId }, header: { 'Idempotency-Key': key } },
          body,
        }),
      ),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: solveKeys.answers(questionId) }),
        queryClient.invalidateQueries({ queryKey: solveKeys.detail(questionId) }),
      ]),
  });
}

/** PATCH with If-Match; the answer carries the new ETag, which replaces the cached one. */
export function useUpdateQuestion(questionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ body, etag }: { body: QuestionUpdate; etag: string }) => {
      let next: string | null = null;
      const question = await api.call(async () => {
        const result = await api.client.PATCH('/questions/{questionId}', {
          params: { path: { questionId }, header: { 'If-Match': etag } },
          body,
        });
        next = result.response.headers.get('ETag');
        return result;
      });
      return { question, etag: next } satisfies QuestionWithTag;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(solveKeys.detail(questionId), updated);
    },
  });
}

/** Refetches the question and its answers after a vote or an acceptance changed the counts, order or state. */
function refresh(queryClient: QueryClient, questionId: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: solveKeys.detail(questionId) }),
    queryClient.invalidateQueries({ queryKey: solveKeys.answers(questionId) }),
  ]);
}

/** Casts or changes a vote (+1 or -1) on a question or an answer, then refreshes both. Needs a session. */
export function useCastVote(questionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vote: { target_type: VoteTarget; target_id: string; value: 1 | -1 }) =>
      api.call(() => api.client.POST('/votes', { body: vote })),
    onSuccess: () => refresh(queryClient, questionId),
  });
}

/** Removes the viewer's vote on a question or an answer, then refreshes both. Needs a session. */
export function useRetractVote(questionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (target: { target_type: VoteTarget; target_id: string }) =>
      api.call(() => api.client.DELETE('/votes', { params: { query: target } })),
    onSuccess: () => refresh(queryClient, questionId),
  });
}

/** Accepts an answer, or clears the acceptance when `answerId` is null; refreshes both afterwards. Question author only. */
export function useAccept(questionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (answerId: string | null) =>
      answerId === null
        ? api.call(() =>
            api.client.POST('/questions/{questionId}/unaccept', {
              params: { path: { questionId } },
            }),
          )
        : api.call(() =>
            api.client.POST('/questions/{questionId}/accept', {
              params: { path: { questionId } },
              body: { answer_id: answerId },
            }),
          ),
    onSuccess: () => refresh(queryClient, questionId),
  });
}

/**
 * Votes and acceptance answer 501 until they are live. Nothing is sent to find out: the controls
 * show for members, and the first 501 hides them for the rest of the session (no error shown).
 */
export function useInteractions() {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: solveKeys.interactions,
    queryFn: () => true,
    initialData: true,
    staleTime: Infinity,
  });
  return {
    available: data,
    /** True (and the controls go away) when the failure is a 501; false for any other error. */
    absorbNotLive: (error: unknown) => {
      const notLive = error instanceof ApiError && error.status === 501;
      if (notLive) queryClient.setQueryData(solveKeys.interactions, false);
      return notLive;
    },
  };
}
