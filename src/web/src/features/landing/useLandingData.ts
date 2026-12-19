import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/http';
import type { components } from '../../api/schema';

/** A project as the contract gives it. */
export type Project = components['schemas']['Project'];

/** How many recent items to read per list: enough to skip the ones the page must not show. */
const RECENT = 20;
/** How many of each the page shows. */
const SHOWN = { projects: 8, people: 4, articles: 3, resources: 4 } as const;

/**
 * Demo fixtures are never shown on the landing (CLAUDE.md: demo accounts do not appear outside
 * local-dev). Demo accounts are named `demo-*`.
 */
const isDemoAccount = (username: string) => username.startsWith('demo-');

/**
 * The newest projects, those that look for people first. Every landing request is a public read,
 * and failures are silent on purpose: a section without data is simply not rendered. The same
 * holds for the hooks below.
 */
export function useLandingProjects() {
  return useQuery({
    retry: false,
    queryKey: ['projects', 'list', 'landing', { limit: RECENT }],
    queryFn: () =>
      api.call(() =>
        api.client.GET('/projects', { params: { query: { limit: RECENT, sort: 'created' } } }),
      ),
    select: (page) =>
      page.items
        .filter((project) => !isDemoAccount(project.owner.username))
        .sort((a, b) => Number(b.open_needs_count > 0) - Number(a.open_needs_count > 0))
        .slice(0, SHOWN.projects),
  });
}

/**
 * Members who chose to appear in the directory, with only the fields they made public. The GitHub
 * ranking (`external`) is left out: those people did not ask to be here.
 */
export function useLandingPeople() {
  return useQuery({
    retry: false,
    queryKey: ['profiles', 'list', 'landing', { source: 'members', limit: RECENT }],
    queryFn: () =>
      api.call(() =>
        api.client.GET('/profiles', { params: { query: { source: 'members', limit: RECENT } } }),
      ),
    select: (page) =>
      page.items.filter((person) => !isDemoAccount(person.username)).slice(0, SHOWN.people),
  });
}

/** The newest articles. */
export function useLandingArticles() {
  return useQuery({
    retry: false,
    queryKey: ['learn', 'articles', 'landing', { limit: RECENT }],
    queryFn: () =>
      api.call(() => api.client.GET('/learn/articles', { params: { query: { limit: RECENT } } })),
    select: (page) =>
      page.items
        .filter((article) => !isDemoAccount(article.author.username))
        .slice(0, SHOWN.articles),
  });
}

/** A catalogue entry as the contract gives it. */
export type Resource = components['schemas']['Resource'];

/** One request for the two views of the catalogue below. */
const landingResources = {
  retry: false,
  queryKey: ['resources', 'list', 'landing', { limit: RECENT }],
  queryFn: () =>
    api.call(() => api.client.GET('/resources', { params: { query: { limit: RECENT } } })),
} as const;

const isReal = (resource: Resource) => resource.provenance !== 'demo';

/** The newest catalogue entries. */
export function useLandingResources() {
  return useQuery({
    ...landingResources,
    select: (page) => page.items.filter(isReal).slice(0, SHOWN.resources),
  });
}

/** One catalogue entry per country, for the map: what exists there when few projects say where they are. */
export function useLandingTools() {
  return useQuery({
    ...landingResources,
    select: (page) => {
      const byCountry = new Map<string, Resource>();
      for (const resource of page.items.filter(isReal)) {
        const country = resource.countries[0];
        if (country !== undefined && !byCountry.has(country)) byCountry.set(country, resource);
      }
      return [...byCountry.values()];
    },
  });
}
