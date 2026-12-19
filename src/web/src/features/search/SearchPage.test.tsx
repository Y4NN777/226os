import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { components } from '../../api/schema';
import { callsTo, mockApi, problemResponse } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';

type SearchResults = components['schemas']['SearchResults'];

const RESOURCE_ID = '7a1c2a34-0000-4000-8000-0000000000a1';

const results: SearchResults = {
  query: 'momo',
  groups: {
    projects: {
      items: [
        {
          type: 'projects',
          id: '7a1c2a34-0000-4000-8000-0000000000d1',
          title: 'Passerelle de paiement',
          snippet: 'Un projet ouvert.',
          lang: 'fr',
        },
      ],
      has_more: false,
    },
    learn: {
      items: [
        {
          type: 'learn',
          id: '7a1c2a34-0000-4000-8000-0000000000c1',
          title: 'Premiers pas avec les paiements mobiles',
          snippet: 'Un guide.',
          lang: null,
        },
      ],
      has_more: false,
    },
    questions: {
      items: [
        {
          type: 'questions',
          id: '7a1c2a34-0000-4000-8000-0000000000b1',
          title: 'Webhook reçu deux fois',
          snippet: 'Le <b>webhook</b> arrive en double.',
          lang: 'en',
        },
      ],
      has_more: true,
    },
    resources: {
      items: [
        {
          type: 'resources',
          id: RESOURCE_ID,
          title: 'API Mobile Money',
          snippet: 'Paiements par téléphone.',
          lang: 'fr',
        },
      ],
      has_more: false,
    },
  },
};

const empty: SearchResults = {
  query: 'zzzz',
  groups: {
    resources: { items: [], has_more: false },
    questions: { items: [], has_more: false },
  },
};

function searchRoute(body: SearchResults) {
  return { 'GET /search': () => jsonResponse(body) };
}

describe('SearchPage', () => {
  it('without a query shows a helpful empty state and sends no request', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi();
    await renderApp('/recherche');
    expect(await screen.findByRole('heading', { level: 1, name: 'Recherche' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Que cherchez-vous/ })).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Votre recherche' })).toHaveValue('');
    expect(callsTo(fetchMock, 'GET /search')).toHaveLength(0);
  });

  it('without a query suggests topics from the demo data, each a search link', async () => {
    setLanguages(['fr-FR']);
    mockApi();
    await renderApp('/recherche');
    const field = await screen.findByRole('searchbox', { name: 'Votre recherche' });
    expect(field).toHaveAttribute('placeholder', 'Ex. webhook, USSD, Go');
    const topics = screen.getByRole('list', { name: 'Sujets' });
    expect(within(topics).getByRole('link', { name: 'mobile-money' })).toHaveAttribute(
      'href',
      '/recherche?q=mobile-money',
    );
    expect(within(topics).getByRole('link', { name: 'webhooks' })).toHaveAttribute(
      'href',
      '/recherche?q=webhooks',
    );
  });

  it('does not search for a single character', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi();
    await renderApp('/recherche?q=a');
    expect(await screen.findByText('2 caractères minimum.')).toBeInTheDocument();
    expect(callsTo(fetchMock, 'GET /search')).toHaveLength(0);
  });

  it('groups results in a fixed order and links every hit to its page', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({
      'GET /search': (request) => {
        expect(new URL(request.url).searchParams.get('q')).toBe('momo');
        return jsonResponse(results);
      },
    });
    await renderApp('/recherche?q=momo');
    await screen.findByRole('heading', { level: 2, name: 'Catalogue' });
    const titles = screen
      .getAllByRole('heading', { level: 2 })
      .map((heading) => heading.textContent)
      .filter((text) => ['Catalogue', 'Questions', 'Apprendre', 'Projets'].includes(text));
    expect(titles).toEqual(['Catalogue', 'Questions', 'Apprendre', 'Projets']);

    expect(screen.getByRole('link', { name: 'API Mobile Money' })).toHaveAttribute(
      'href',
      `/discover/${RESOURCE_ID}`,
    );
    expect(screen.getByRole('link', { name: 'Webhook reçu deux fois' })).toHaveAttribute(
      'href',
      '/questions/7a1c2a34-0000-4000-8000-0000000000b1',
    );
    expect(
      screen.getByRole('link', { name: 'Premiers pas avec les paiements mobiles' }),
    ).toHaveAttribute('href', '/apprendre/articles/7a1c2a34-0000-4000-8000-0000000000c1');
    expect(screen.getByRole('link', { name: 'Passerelle de paiement' })).toHaveAttribute(
      'href',
      '/build/7a1c2a34-0000-4000-8000-0000000000d1',
    );
    expect(callsTo(fetchMock, 'GET /search')).toHaveLength(1);
  });

  it('titles the page with the query and counts a group only when it is complete', async () => {
    setLanguages(['fr-FR']);
    mockApi(searchRoute(results));
    await renderApp('/recherche?q=momo');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Résultats pour « momo »' }),
    ).toBeInTheDocument();
    const catalogue = (await screen.findByRole('heading', { level: 2, name: 'Catalogue' }))
      .parentElement;
    expect(catalogue).toHaveTextContent(/^Catalogue1$/);
    // Questions has more results than shown: a count would be false.
    const questions = screen.getByRole('heading', { level: 2, name: 'Questions' }).parentElement;
    expect(questions).toHaveTextContent(/^Questions$/);
  });

  it('renders snippets as plain text, never as HTML', async () => {
    setLanguages(['fr-FR']);
    mockApi(searchRoute(results));
    await renderApp('/recherche?q=momo');
    expect(await screen.findByText('Le <b>webhook</b> arrive en double.')).toBeInTheDocument();
    expect(document.querySelector('b')).toBeNull();
  });

  it('marks a hit whose language differs from the interface language', async () => {
    setLanguages(['fr-FR']);
    mockApi(searchRoute(results));
    await renderApp('/recherche?q=momo');
    // The shared row marks the user content (title and snippet), not the whole row.
    const english = await screen.findByRole('heading', { name: 'Webhook reçu deux fois' });
    expect(english).toHaveAttribute('lang', 'en');
    expect(screen.getByText('Le <b>webhook</b> arrive en double.')).toHaveAttribute('lang', 'en');
    const french = screen.getByRole('heading', { name: 'API Mobile Money' });
    expect(french).not.toHaveAttribute('lang');
    const unknown = screen.getByRole('heading', {
      name: 'Premiers pas avec les paiements mobiles',
    });
    expect(unknown).not.toHaveAttribute('lang');
  });

  it('notes, without a link, that a group has more results', async () => {
    setLanguages(['fr-FR']);
    mockApi(searchRoute(results));
    await renderApp('/recherche?q=momo');
    const note = await screen.findByText('Affinez la recherche pour voir plus de résultats.');
    expect(note.closest('a')).toBeNull();
    expect(screen.getAllByText(/Affinez la recherche/)).toHaveLength(1);
  });

  it('offers to ask the question when every group is empty', async () => {
    setLanguages(['fr-FR']);
    mockApi(searchRoute(empty));
    await renderApp('/recherche?q=zzzz');
    expect((await screen.findAllByText(/Aucun résultat pour .*zzzz/)).length).toBeGreaterThan(0);
    // Astryx may also announce the message in its aria-live status region, so match the visible copy only.
    const visible = screen
      .getAllByText(/la réponse servira aux suivants/)
      .filter((el) => !el.closest('[data-astryx-live-region]'));
    expect(visible).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Poser la question' })).toHaveAttribute(
      'href',
      '/solve?title=zzzz',
    );
    expect(screen.queryByRole('heading', { level: 2, name: 'Catalogue' })).not.toBeInTheDocument();
  });

  it('shows the wait on a 429 and recovers on retry', async () => {
    setLanguages(['fr-FR']);
    let calls = 0;
    mockApi({
      'GET /search': () => {
        calls += 1;
        return calls === 1
          ? problemResponse(429, 'RATE_LIMITED', { retryAfter: 12 })
          : jsonResponse(results);
      },
    });
    await renderApp('/recherche?q=momo');
    expect(await screen.findByText(/Réessayez dans 12 s\./)).toBeInTheDocument();
    expect(screen.getByText(/Référence.*req-test-1/)).toBeInTheDocument();
    await userEvent.setup({ delay: null }).click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('link', { name: 'API Mobile Money' })).toBeInTheDocument();
  });

  it('offers a retry after a network failure', async () => {
    setLanguages(['en-US']);
    let calls = 0;
    mockApi({
      'GET /search': () => {
        calls += 1;
        return calls === 1 ? Promise.reject(new TypeError('offline')) : jsonResponse(results);
      },
    });
    await renderApp('/recherche?q=momo');
    expect(await screen.findByText('Search failed')).toBeInTheDocument();
    await userEvent.setup({ delay: null }).click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'API Mobile Money' })).toBeInTheDocument();
    expect(calls).toBe(2);
  });

  it('puts the submitted query in the URL and searches for it', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({
      'GET /search': (request) =>
        jsonResponse({ ...results, query: new URL(request.url).searchParams.get('q') ?? '' }),
    });
    const { router } = await renderApp('/recherche');
    const box = await screen.findByRole('searchbox', { name: 'Votre recherche' });
    await userEvent.setup({ delay: null }).type(box, '  orange money  ');
    await userEvent
      .setup({ delay: null })
      .click(screen.getByRole('button', { name: 'Rechercher' }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ q: 'orange money' });
    });
    await screen.findByRole('link', { name: 'API Mobile Money' });
    expect(
      callsTo(fetchMock, 'GET /search').map((r) => new URL(r.url).searchParams.get('q')),
    ).toEqual(['orange money']);

    act(() => {
      router.history.back();
    });
    await waitFor(() => {
      expect(router.state.location.search).toEqual({});
    });
    expect(await screen.findByRole('heading', { name: /Que cherchez-vous/ })).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Votre recherche' })).toHaveValue('');
  });

  it('speaks English', async () => {
    setLanguages(['en-US']);
    mockApi(searchRoute(results));
    await renderApp('/recherche?q=momo');
    expect(await screen.findByRole('heading', { level: 2, name: 'Learn' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Projects' })).toBeInTheDocument();
    expect(screen.getByText(/Refine your search to see more/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Ask: “/ })).toBeInTheDocument();
  });
});
