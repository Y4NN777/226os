import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { callsTo, mockApi, problemResponse } from '../../test/api';
import { jsonResponse, renderApp, renderWithProviders, setLanguages } from '../../test/render';
import { queryVisibleAlerts } from '../../test/visibleText';
import { IndustrySection } from './IndustrySection';
import { validateIndustrySearch } from './routeSearch';
import { industryLink } from './testFixtures';

const path = 'GET /learn/industry-links';
/** Nobody has shared anything: the shared readings have their own tests. */
const noReading = {
  'GET /learn/readings': () => jsonResponse({ items: [], next_cursor: null }),
};
const page = (
  items: unknown[],
  themes: string[] = ['africa', 'data'],
  next: string | null = null,
) => jsonResponse({ items, next_cursor: next, themes });

async function open(routes: Parameters<typeof mockApi>[0], address = '/apprendre/a-suivre') {
  setLanguages(['fr-FR']);
  const fetchMock = mockApi({ ...noReading, ...routes });
  const view = await renderApp(address);
  await screen.findByRole('heading', { level: 1, name: 'À suivre' });
  return { ...view, fetchMock, user: userEvent.setup({ delay: null }) };
}

describe('« À suivre »', () => {
  it('credits each link with its source and its licence, and opens it without saying where from', async () => {
    const { container } = await open({
      [path]: () => page([industryLink(1, { lang: 'en', title: 'A title' })]),
    });
    const list = within(await screen.findByRole('list', { name: 'Liens récents' }));
    const row = list.getByRole('listitem');
    const title = within(row).getByRole('link', { name: /^A title/ });
    expect(title).toHaveAttribute('href', 'https://blog.example/1');
    expect(title).toHaveAttribute('target', '_blank');
    expect(title).toHaveAttribute('rel', 'noopener noreferrer');
    expect(within(row).getByRole('heading', { level: 3 })).toHaveAttribute('lang', 'en');
    expect(row).toHaveTextContent('Un blog');
    expect(row).toHaveTextContent('Données');
    expect(row.querySelector('time')).toHaveAttribute('datetime', '2026-12-18T09:00:00Z');
    expect(within(row).getByRole('link', { name: /^CC BY 4\.0/ })).toHaveAttribute(
      'href',
      'https://creativecommons.org/licenses/by/4.0/',
    );
    // Nothing of the source is loaded by the page itself.
    expect(container.querySelector('main img, iframe')).toBeNull();
  });

  it('offers only the themes that have a link, and keeps the choice in the address', async () => {
    const { user, router, fetchMock } = await open({
      [path]: () => page([industryLink(1)]),
    });
    const themes = within(await screen.findByRole('navigation', { name: 'Thèmes' }));
    expect(themes.getAllByRole('link').map((a) => a.textContent)).toEqual([
      'Tout',
      'Numérique en Afrique',
      'Données',
    ]);
    expect(themes.getByRole('link', { name: 'Tout' })).toHaveAttribute('aria-current', 'true');
    await user.click(themes.getByRole('link', { name: 'Numérique en Afrique' }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ theme: 'africa' });
    });
    await waitFor(() => {
      const asked = callsTo(fetchMock, path).map((r) => new URL(r.url).searchParams.get('theme'));
      expect(asked).toEqual([null, 'africa']);
    });
  });

  it('is calm when there is nothing, which is also what it says while the feed is off', async () => {
    await open({ [path]: () => page([], []) });
    expect(await screen.findByText('Rien à suivre pour l’instant')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Thèmes' })).not.toBeInTheDocument();
    expect(queryVisibleAlerts()).toHaveLength(0);
  });

  it('reads the next page on demand', async () => {
    const { user, fetchMock } = await open({
      [path]: (request: Request) =>
        new URL(request.url).searchParams.has('cursor')
          ? page([industryLink(2)])
          : page([industryLink(1)], ['data'], 'next'),
    });
    await user.click(await screen.findByRole('button', { name: 'Afficher plus de liens' }));
    expect(await screen.findByRole('link', { name: /^Titre 2/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Titre 1/ })).toBeInTheDocument();
    expect(callsTo(fetchMock, path)).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Afficher plus de liens' })).toBeNull();
  });

  it('says what went wrong, and tries again on request', async () => {
    let failing = true;
    const { user } = await open({
      [path]: () => (failing ? problemResponse(500, 'INTERNAL_ERROR') : page([industryLink(1)])),
    });
    const retry = await screen.findByRole('button', { name: 'Réessayer' });
    failing = false;
    await user.click(retry);
    expect(await screen.findByRole('link', { name: /^Titre 1/ })).toBeInTheDocument();
  });

  it('is reached from Apprendre', async () => {
    setLanguages(['fr-FR']);
    mockApi({
      'GET /learn/articles': () => jsonResponse({ items: [], next_cursor: null, total: 0 }),
      'GET /learn/series': () => jsonResponse({ items: [], next_cursor: null, total: 0 }),
    });
    await renderApp('/apprendre');
    expect(await screen.findByRole('link', { name: 'À suivre' })).toHaveAttribute(
      'href',
      '/apprendre/a-suivre',
    );
  });
});

describe('validateIndustrySearch', () => {
  it('keeps a known theme and drops the rest', () => {
    expect(validateIndustrySearch({ theme: 'ai', x: '1' })).toEqual({ theme: 'ai' });
    expect(validateIndustrySearch({ theme: 'sport' })).toEqual({});
  });
});

describe('IndustrySection', () => {
  it('shows a few links and the way to the page', async () => {
    setLanguages(['fr-FR']);
    mockApi({ [path]: () => page([1, 2, 3, 4, 5].map((n) => industryLink(n))) });
    const { createMemoryHistory, createRootRoute, createRouter, RouterProvider } =
      await import('@tanstack/react-router');
    const router = createRouter({
      routeTree: createRootRoute({ component: () => <IndustrySection /> }),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    });
    renderWithProviders(<RouterProvider router={router} />);
    const section = within(await screen.findByRole('region', { name: 'À suivre' }));
    expect(section.getAllByRole('listitem')).toHaveLength(4);
    expect(section.getByRole('link', { name: 'Tout le fil' })).toHaveAttribute(
      'href',
      '/apprendre/a-suivre',
    );
  });

  it.each([
    ['empty', () => page([], [])],
    ['down', () => problemResponse(500, 'INTERNAL_ERROR')],
  ])('is absent when the list is %s', async (_, answer) => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({ [path]: answer });
    const { container } = renderWithProviders(<IndustrySection />);
    await waitFor(() => {
      expect(callsTo(fetchMock, path)).toHaveLength(1);
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(container.querySelector('section')).toBeNull();
  });
});
