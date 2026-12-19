import { useQueries, useQuery } from '@tanstack/react-query';
import { api } from '../../api/http';
import type { components } from '../../api/schema';
import { useMe } from '../settings/useMe';

type Question = components['schemas']['Question'];
type QuestionPage = components['schemas']['QuestionPage'];

/** Small previews: the home page shows four entries per section and links to the full lists. */
const LIMIT = 4;
/** Projects to join: two rows of cards on a wide screen. */
const PROJECTS = 8;
/** Skills used to look for questions, one request each. */
const SKILLS = 3;

/** One key per section; a failing section never touches the others. */
export const homeKeys = {
  articles: ['learn', 'articles', 'home'] as const,
  questions: (query: object) => ['questions', 'list', 'home', query] as const,
  resources: (query: object) => ['resources', 'list', query] as const,
  projects: (query: object) => ['projects', 'list', 'home', query] as const,
};

/** What the member told us, which picks the content below. Unknown (or failed) means nothing picked. */
export function useInterests() {
  const me = useMe();
  return {
    isReady: !me.isPending,
    username: me.data?.profile.username,
    skills: me.data?.profile.skills.slice(0, SKILLS) ?? [],
    country: me.data?.profile.country ?? undefined,
  };
}

/** The latest articles. Not retried automatically: the error state offers an explicit retry. */
export function useHomeArticles() {
  return useQuery({
    queryKey: homeKeys.articles,
    retry: false,
    queryFn: () =>
      api.call(() => api.client.GET('/learn/articles', { params: { query: { limit: LIMIT } } })),
  });
}

/** Shared options of every home question list; `enabled` gates the request. */
function questionsQuery(
  query: { tag?: string; author?: string; state?: 'open' },
  enabled: boolean,
) {
  return {
    queryKey: homeKeys.questions(query),
    enabled,
    retry: false,
    queryFn: () =>
      api.call(() =>
        api.client.GET('/questions', { params: { query: { ...query, limit: LIMIT } } }),
      ),
  };
}

/** The member's own questions; disabled until the username is known. */
export function useMyQuestions(username: string | undefined) {
  return useQuery(questionsQuery({ author: username ?? '' }, username !== undefined));
}

/**
 * Questions still without a solution on the member's subjects, asked by someone else: one
 * request per skill, merged without duplicates and cut to the preview size. `isPending` stays
 * true while any request is in flight.
 */
export function useQuestionsToHelp(skills: readonly string[], username: string | undefined) {
  return useQueries({
    queries: skills.map((tag) => questionsQuery({ tag }, true)),
    combine: (results) => {
      const seen = new Set<string>();
      const items = results
        .flatMap((result: { data?: QuestionPage | undefined }) => result.data?.items ?? [])
        .filter(
          (question: Question) =>
            question.state !== 'resolved' &&
            question.author.username !== username &&
            !seen.has(question.id) &&
            Boolean(seen.add(question.id)),
        )
        .slice(0, LIMIT);
      return { items, isPending: results.some((result) => result.isPending) };
    },
  });
}

/** The latest questions from everyone; `enabled` lets the page wait for the session. */
export function useHomeQuestions(enabled: boolean) {
  return useQuery(questionsQuery({}, enabled));
}

/** Resources, narrowed to the member's country when known. */
export function useHomeResources(country: string | undefined, enabled: boolean) {
  const query = { limit: LIMIT, ...(country ? { country: [country] } : {}) };
  return useQuery({
    queryKey: homeKeys.resources(query),
    enabled,
    retry: false,
    queryFn: () => api.call(() => api.client.GET('/resources', { params: { query } })),
  });
}

/** Projects of everybody, those that look for the most people first. */
export function useHomeProjects() {
  const query = { limit: PROJECTS, sort: 'needs' } as const;
  return useQuery({
    queryKey: homeKeys.projects(query),
    retry: false,
    queryFn: () => api.call(() => api.client.GET('/projects', { params: { query } })),
  });
}

/** The projects the member owns; disabled until the username is known. */
export function useOwnProjects(username: string | undefined) {
  const query = { limit: LIMIT, owner: username ?? '' };
  return useQuery({
    queryKey: homeKeys.projects(query),
    enabled: username !== undefined,
    retry: false,
    queryFn: () => api.call(() => api.client.GET('/projects', { params: { query } })),
  });
}
