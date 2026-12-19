import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { callsTo, mockApi, problemResponse } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import { selectOption } from '../../test/select';
import { listParams, resource, rowOf } from './testFixtures';
import { findVisibleText, getVisibleText } from '../../test/visibleText';

const senegal = resource({ id: 'a0000000-0000-4000-8000-000000000001', name: 'Wave Pay' });
const kenya = resource({
  id: 'a0000000-0000-4000-8000-000000000002',
  name: 'Safari Hub',
  countries: ['KE'],
  verification_status: 'claimed',
  last_verified_at: null,
});
const pan = resource({
  id: 'a0000000-0000-4000-8000-000000000003',
  name: 'Sans Pays',
  countries: [],
  verification_status: 'stale',
});
const ghana = resource({
  id: 'a0000000-0000-4000-8000-000000000004',
  name: 'Accra Gate',
  countries: ['GH'],
  verification_status: 'disputed',
});

function page(
  items: ReturnType<typeof resource>[],
  next: string | null = null,
  total = items.length,
) {
  return jsonResponse({ items, next_cursor: next, total });
}

function searchOf(request: Request) {
  return new URL(request.url).searchParams;
}

describe('DiscoverPage', () => {
  it('asks the server for West Africa in one request and shows what it returns', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({ 'GET /resources': () => page([senegal, ghana]) });
    await renderApp('/discover');

    expect(await screen.findByRole('link', { name: 'Wave Pay' })).toHaveAttribute(
      'href',
      '/discover/a0000000-0000-4000-8000-000000000001',
    );
    expect(screen.getByRole('link', { name: 'Accra Gate' })).toBeInTheDocument();
    expect(screen.queryByText(/Afrique de l’Ouest d’abord/)).not.toBeInTheDocument();
    const params = listParams(fetchMock, 'first');
    expect(params.get('limit')).toBe('50');
    // Nobody is left out by default.
    expect(params.has('country')).toBe(false);
    expect(callsTo(fetchMock, 'GET /resources')).toHaveLength(1);
  });

  it('marks demo fixtures with a badge and live entries without one', async () => {
    setLanguages(['fr-FR']);
    const demo = resource({
      id: 'a0000000-0000-4000-8000-000000000009',
      name: 'Exemple Démo',
      provenance: 'demo',
    });
    mockApi({ 'GET /resources': () => page([senegal, demo]) });
    await renderApp('/discover');
    const demoRow = rowOf(await screen.findByRole('link', { name: 'Exemple Démo' }));
    expect(within(demoRow).getByText('Démo')).toBeInTheDocument();
    const liveRow = rowOf(screen.getByRole('link', { name: 'Wave Pay' }));
    expect(within(liveRow).queryByText('Démo')).not.toBeInTheDocument();
  });

  it('shows the category, the countries by name, the verification and the last update', async () => {
    setLanguages(['fr-FR']);
    mockApi({
      'GET /resources': () => page([resource({ ...senegal, category: 'maps-addressing' })]),
    });
    await renderApp('/discover');
    const link = await screen.findByRole('link', { name: 'Wave Pay' });
    expect(screen.getByRole('heading', { level: 3, name: 'Wave Pay' })).toContainElement(link);
    const row = rowOf(link);
    expect(within(row).getByText('Encaissement mobile money.')).toBeInTheDocument();
    expect(within(row).getByText('Cartes et adressage')).toBeInTheDocument();
    expect(within(row).getByText('Sénégal, Côte d’Ivoire')).toBeInTheDocument();
    expect(within(row).queryByText('SN')).not.toBeInTheDocument();
    expect(within(row).getByText('Vérifié')).toBeInTheDocument();
    expect(within(row).getByText('Mis à jour le 10 nov. 2026')).toBeInTheDocument();
    // A woven picture in the colour of what it serves, not the initials of the name, and nothing loaded from elsewhere.
    expect(row.querySelector('.thumb [fill="#1a7a70"]')).not.toBeNull();
    expect(row.querySelector('img')).toBeNull();
    expect(within(row).queryByText('WP')).not.toBeInTheDocument();
  });

  it('names three countries and counts the others', async () => {
    setLanguages(['fr-FR']);
    mockApi({
      'GET /resources': () => page([resource({ countries: ['SN', 'CI', 'BF', 'ML', 'TG'] })]),
    });
    await renderApp('/discover');
    expect(
      await screen.findByText('Sénégal, Côte d’Ivoire, Burkina Faso et 2 autres'),
    ).toBeInTheDocument();
  });

  it('labels every verification status with text', async () => {
    setLanguages(['fr-FR']);
    const withStatus = (
      n: number,
      verification_status: ReturnType<typeof resource>['verification_status'],
    ) =>
      resource({
        id: `b0000000-0000-4000-8000-00000000000${String(n)}`,
        name: `Fiche ${String(n)}`,
        verification_status,
      });
    mockApi({
      'GET /resources': () =>
        page([
          withStatus(1, 'verified'),
          withStatus(2, 'claimed'),
          withStatus(3, 'unverified'),
          withStatus(4, 'stale'),
          withStatus(5, 'disputed'),
        ]),
    });
    await renderApp('/discover');
    for (const [n, text] of [
      [1, 'Vérifié'],
      [2, 'Déclaré'],
      [3, 'Non vérifié'],
      [4, 'À revérifier'],
      [5, 'Contesté'],
    ] as const) {
      const row = rowOf(await screen.findByRole('link', { name: `Fiche ${String(n)}` }));
      expect(within(row).getByText(text)).toBeInTheDocument();
    }
  });

  it('loads the next page with its cursor and the same region, then hides the button', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({
      'GET /resources': (request) =>
        searchOf(request).get('cursor') === null ? page([senegal], 'c1') : page([ghana], null),
    });
    await renderApp('/discover?region=west');
    await screen.findByRole('link', { name: 'Wave Pay' });

    await userEvent
      .setup({ delay: null })
      .click(screen.getByRole('button', { name: 'Afficher plus' }));
    expect(await screen.findByRole('link', { name: 'Accra Gate' })).toBeInTheDocument();
    const calls = callsTo(fetchMock, 'GET /resources');
    expect(calls).toHaveLength(2);
    expect(searchOf(calls[1] as Request).get('cursor')).toBe('c1');
    expect(searchOf(calls[1] as Request).get('country')).toContain('BF');
    expect(screen.queryByRole('button', { name: 'Afficher plus' })).not.toBeInTheDocument();
  });

  it('narrows to West Africa on request and keeps the filter in the URL', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({ 'GET /resources': () => page([senegal, kenya, pan]) });
    const { router } = await renderApp('/discover');
    await screen.findByRole('link', { name: 'Wave Pay' });

    await selectOption(screen.getByRole('button', { name: /^Pays/ }), 'Afrique de l’Ouest');
    await waitFor(() => {
      expect(router.state.location.search).toMatchObject({ region: 'west' });
    });
    // One comma-separated parameter (form, explode false), as the contract requires.
    expect(listParams(fetchMock, 'last').getAll('country')).toEqual([
      'BJ,BF,CV,CI,GM,GH,GN,GW,LR,ML,MR,NE,NG,SN,SL,TG',
    ]);
  });

  it('sends a single picked country to the server and does not filter client-side', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({
      'GET /resources': (request) =>
        // The server owns the country filter: whatever it returns is shown as is.
        searchOf(request).get('country') === 'GH' ? page([kenya]) : page([senegal]),
    });
    const { router } = await renderApp('/discover');
    await screen.findByRole('link', { name: 'Wave Pay' });

    await userEvent.setup({ delay: null }).click(screen.getByRole('button', { name: /^Pays/ }));
    await userEvent
      .setup({ delay: null })
      .click(await screen.findByRole('option', { name: 'Ghana' }));
    expect(await screen.findByRole('link', { name: 'Safari Hub' })).toBeInTheDocument();
    expect(router.state.location.search).toMatchObject({ country: 'GH' });
    expect(listParams(fetchMock, 'last').get('country')).toBe('GH');
  });

  it('offers West African countries by their localized names', async () => {
    setLanguages(['en-US']);
    mockApi({ 'GET /resources': () => page([senegal]) });
    await renderApp('/discover');
    await screen.findByRole('link', { name: 'Wave Pay' });
    await userEvent.setup({ delay: null }).click(screen.getByRole('button', { name: /^Country/ }));
    expect(await screen.findByRole('option', { name: 'Senegal' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Côte d’Ivoire' })).toBeInTheDocument();
  });

  it('submits the text on Enter, adds a need, then goes back to everything', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({
      'GET /resources': () => page([resource({ ...senegal, category: 'sms-ussd' })]),
    });
    const { router } = await renderApp('/discover');
    await screen.findByRole('link', { name: 'Wave Pay' });
    const user = userEvent.setup({ delay: null });
    await user.type(screen.getByRole('searchbox', { name: 'Nom ou besoin' }), 'momo{Enter}');
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ q: 'momo' });
    });
    await user.click(await screen.findByRole('button', { name: 'Messages' }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ q: 'momo', need: 'messages' });
    });
    await waitFor(() => {
      expect(listParams(fetchMock, 'last').get('q')).toBe('momo');
      expect(listParams(fetchMock, 'last').get('category')).toBe('chat-messaging');
    });
    await user.click(screen.getByRole('button', { name: 'Tout' }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ q: 'momo' });
    });
  });

  it('keeps the type and the order of an old address, with a way out', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({ 'GET /resources': () => page([senegal]) });
    const { router } = await renderApp('/discover?type=sdk&sort=verified&view=list');
    await screen.findByRole('link', { name: 'Wave Pay' });
    const sent = callsTo(fetchMock, 'GET /resources').map(searchOf);
    expect(
      sent.some((query) => query.get('type') === 'sdk' && query.get('sort') === 'verified'),
    ).toBe(true);
    await userEvent
      .setup({ delay: null })
      .click(screen.getByRole('button', { name: 'Effacer les filtres' }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({});
    });
  });

  it('keeps the rows on screen until those of the next filter are there', async () => {
    setLanguages(['fr-FR']);
    let answer: (response: Response) => void = () => undefined;
    let isFirst = true;
    mockApi({
      'GET /resources': () => {
        if (isFirst) return page([senegal]);
        return new Promise<Response>((resolve) => {
          answer = resolve;
        });
      },
    });
    const { router } = await renderApp('/discover');
    await screen.findByRole('link', { name: 'Wave Pay' });
    isFirst = false;
    await act(() => router.navigate({ to: '/discover', search: { country: 'KE' } }));
    const row = screen.getByRole('link', { name: 'Wave Pay' });
    expect(row).toBeVisible();
    expect(row.closest('[data-refreshing]')).not.toBeNull();
    await act(async () => {
      answer(page([{ ...senegal, name: 'Kenya Locations' }]));
      await Promise.resolve();
    });
    expect(await screen.findByRole('link', { name: 'Kenya Locations' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Wave Pay' })).not.toBeInTheDocument();
  });

  it('turns the list into cards, and finds them again on the next visit', async () => {
    setLanguages(['fr-FR']);
    localStorage.clear();
    mockApi({ 'GET /resources': () => page([senegal]) });
    const { unmount } = await renderApp('/discover');
    const user = userEvent.setup({ delay: null });
    await user.click(await screen.findByRole('button', { name: 'Cartes' }));
    expect(screen.getByRole('list', { name: 'Résultats' })).toHaveClass('ui-card-grid');
    expect(screen.getByRole('link', { name: 'Wave Pay' })).toBeVisible();
    unmount();
    await renderApp('/discover');
    await screen.findByRole('link', { name: 'Wave Pay' });
    expect(screen.getByRole('list', { name: 'Résultats' })).toHaveClass('ui-card-grid');
    localStorage.clear();
  });

  it('is one list first: no sort menu, no type bar, no trail', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /resources': () => page([senegal]) });
    await renderApp('/discover');
    await screen.findByRole('link', { name: 'Wave Pay' });
    expect(screen.getByRole('list', { name: 'Résultats' })).toHaveClass('ui-list');
    expect(screen.queryByRole('combobox', { name: /^Trier/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Fil d’Ariane' })).not.toBeInTheDocument();
  });

  it('keeps the search icon inside the field: no separate search button', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /resources': () => page([senegal]) });
    await renderApp('/discover');
    await screen.findByRole('link', { name: 'Wave Pay' });
    expect(screen.getByRole('searchbox', { name: 'Nom ou besoin' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Rechercher' })).not.toBeInTheDocument();
  });

  it('shows and removes an active category filter coming from the URL', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({ 'GET /resources': () => page([senegal]) });
    const { router } = await renderApp('/discover?category=payments');
    await screen.findByRole('link', { name: 'Wave Pay' });
    expect(callsTo(fetchMock, 'GET /resources').map((r) => searchOf(r).get('category'))).toContain(
      'payments',
    );
    expect(screen.getByText('Catégorie : payments')).toBeInTheDocument();
    await userEvent
      .setup({ delay: null })
      .click(screen.getByRole('button', { name: 'Retirer le filtre de catégorie' }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({});
    });
  });

  it('offers every country when the West Africa view is empty', async () => {
    setLanguages(['fr-FR']);
    mockApi({
      // The server applies the region: nothing for West Africa, Kenya for every country.
      'GET /resources': (request) => (searchOf(request).has('country') ? page([]) : page([kenya])),
    });
    const { router } = await renderApp('/discover?region=west');
    expect(await findVisibleText('Aucune fiche ne correspond')).toBeInTheDocument();
    await userEvent
      .setup({ delay: null })
      .click(screen.getByRole('button', { name: 'Voir tous les pays' }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({});
    });
    expect(await screen.findByRole('link', { name: 'Safari Hub' })).toBeInTheDocument();
  });

  it('suggests removing filters when nothing matches elsewhere', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /resources': () => page([]) });
    await renderApp('/discover?q=zzz');
    expect(await findVisibleText('Aucune fiche ne correspond')).toBeInTheDocument();
    // Astryx may also announce the message in its aria-live status region, so match the visible copy only.
    const visible = screen
      .getAllByText('Changez le pays ou le besoin.')
      .filter((el) => !el.closest('[data-astryx-live-region]'));
    expect(visible).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Voir tous les pays' })).not.toBeInTheDocument();
  });

  it('offers to clear the filters from the empty state', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /resources': () => page([]) });
    const { router } = await renderApp('/discover?q=zzz');
    expect(await findVisibleText('Aucune fiche ne correspond')).toBeInTheDocument();
    await userEvent
      .setup({ delay: null })
      .click(screen.getByRole('button', { name: 'Effacer les filtres' }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({});
    });
  });

  it('shows the error with the request reference and retries', async () => {
    setLanguages(['fr-FR']);
    let calls = 0;
    mockApi({
      'GET /resources': () =>
        calls++ === 0 ? problemResponse(500, 'INTERNAL_ERROR') : page([senegal]),
    });
    await renderApp('/discover');
    expect(await findVisibleText('Référence : req-test-1')).toBeInTheDocument();
    await userEvent.setup({ delay: null }).click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('link', { name: 'Wave Pay' })).toBeInTheDocument();
  });

  it('retries once on its own after a dropped connection', async () => {
    setLanguages(['fr-FR']);
    let calls = 0;
    mockApi({
      'GET /resources': () => {
        if (calls++ === 0) throw new TypeError('Failed to fetch');
        return page([senegal]);
      },
    });
    await renderApp('/discover');
    expect(
      await screen.findByRole('link', { name: 'Wave Pay' }, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(calls).toBe(2);
  });

  it('tells how long to wait on a rate limit', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /resources': () => problemResponse(429, 'RATE_LIMITED', { retryAfter: 12 }) });
    await renderApp('/discover');
    expect(await findVisibleText(/Réessayez dans 12 s/)).toBeInTheDocument();
  });

  it('keeps the list and reports an error when loading more fails', async () => {
    setLanguages(['fr-FR']);
    mockApi({
      'GET /resources': (request) =>
        searchOf(request).get('cursor') === null
          ? page([senegal], 'c1')
          : problemResponse(500, 'INTERNAL_ERROR'),
    });
    await renderApp('/discover');
    await userEvent
      .setup({ delay: null })
      .click(await screen.findByRole('button', { name: 'Afficher plus' }));
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'Wave Pay' })).toBeInTheDocument();
  });

  it('keeps the heading outline: h1, a hidden « Résultats » h2, then one h3 per row', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /resources': () => page([senegal]) });
    await renderApp('/discover');
    await screen.findByRole('link', { name: 'Wave Pay' });
    const results = screen.getByRole('region', { name: 'Résultats' });
    expect(
      within(results).getByRole('heading', { level: 2, name: 'Résultats' }),
    ).toBeInTheDocument();
    expect(
      within(results).getByRole('heading', { level: 3, name: 'Wave Pay' }),
    ).toBeInTheDocument();
  });

  it('says which place is shown: every country first, then West Africa', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /resources': () => page([senegal]) });
    await renderApp('/discover');
    await screen.findByRole('link', { name: 'Wave Pay' });
    expect(screen.getByRole('button', { name: /^Pays/ })).toHaveTextContent('Tous les pays');
    await selectOption(screen.getByRole('button', { name: /^Pays/ }), 'Afrique de l’Ouest');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Pays/ })).toHaveTextContent('Afrique de l’Ouest');
    });
  });

  it('shows the raw category code when the label is unknown', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /resources': () => page([senegal]) });
    await renderApp('/discover');
    const row = rowOf(await screen.findByRole('link', { name: 'Wave Pay' }));
    expect(within(row).getByText('payments')).toBeInTheDocument();
  });

  it('counts the whole catalogue from the total, before and after loading more', async () => {
    setLanguages(['fr-FR']);
    mockApi({
      'GET /resources': (request) =>
        searchOf(request).get('cursor') === null
          ? page([senegal, ghana], 'c1', 3)
          : page([pan], null, 3),
    });
    await renderApp('/discover');
    await screen.findByRole('link', { name: 'Wave Pay' });
    expect(getVisibleText('3 fiches')).toBeInTheDocument();
    await userEvent
      .setup({ delay: null })
      .click(screen.getByRole('button', { name: 'Afficher plus' }));
    await screen.findByRole('link', { name: 'Sans Pays' });
    expect(getVisibleText('3 fiches')).toBeInTheDocument();
  });

  it('says « 1 fiche » in the singular', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /resources': () => page([senegal]) });
    await renderApp('/discover');
    await screen.findByRole('link', { name: 'Wave Pay' });
    expect(getVisibleText('1 fiche')).toBeInTheDocument();
  });

  it('offers only the needs that hold an entry, payment last', async () => {
    setLanguages(['fr-FR']);
    mockApi({
      'GET /resources': () =>
        page([
          resource({ ...senegal, category: 'mobile-money' }),
          resource({ ...ghana, category: 'ai-models' }),
        ]),
    });
    await renderApp('/discover');
    await screen.findByRole('link', { name: 'Wave Pay' });
    const chips = within(screen.getByRole('group', { name: 'Besoin' })).getAllByRole('button');
    expect(chips.map((chip) => chip.textContent)).toEqual(['Tout', 'Langues et IA', 'Paiement']);
    expect(chips[0]).toHaveAttribute('aria-pressed', 'true');
  });

  it('offers every need when the catalogue is longer than a page', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /resources': () => page([senegal], 'c1', 80) });
    await renderApp('/discover');
    await screen.findByRole('link', { name: 'Wave Pay' });
    expect(
      within(screen.getByRole('group', { name: 'Besoin' })).getAllByRole('button'),
    ).toHaveLength(7);
  });

  it('reads a need from the address: one request for each category, merged by name', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({
      'GET /resources': (request) => {
        const query = searchOf(request);
        if (query.get('category') === 'sms-ussd') {
          return query.get('cursor') === null ? page([senegal], 's2', 2) : page([pan], null, 2);
        }
        return query.get('category') === 'chat-messaging' ? page([ghana]) : page([]);
      },
    });
    await renderApp('/discover?need=messages');
    await screen.findByRole('link', { name: 'Wave Pay' });
    const names = () => screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(names()).toEqual(['Accra Gate', 'Wave Pay']);
    expect(getVisibleText('3 fiches')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Messages' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await userEvent
      .setup({ delay: null })
      .click(screen.getByRole('button', { name: 'Afficher plus' }));
    await screen.findByRole('link', { name: 'Sans Pays' });
    // Only the category that had more is asked again.
    expect(listParams(fetchMock, 'last').get('category')).toBe('sms-ussd');
    expect(listParams(fetchMock, 'last').get('cursor')).toBe('s2');
    expect(screen.queryByRole('button', { name: 'Afficher plus' })).not.toBeInTheDocument();
  });

  it('presses the chip of a category that comes from a link', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({ 'GET /resources': () => page([senegal]) });
    await renderApp('/discover?category=ai-models');
    await screen.findByRole('link', { name: 'Wave Pay' });
    expect(callsTo(fetchMock, 'GET /resources').map((r) => searchOf(r).get('category'))).toContain(
      'ai-models',
    );
    expect(screen.getByRole('button', { name: 'Langues et IA' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByText('Catégorie : Modèles et API d’IA')).toBeInTheDocument();
  });

  it('renders in English', async () => {
    setLanguages(['en-US']);
    mockApi({ 'GET /resources': () => page([senegal]) });
    await renderApp('/discover');
    const row = rowOf(await screen.findByRole('link', { name: 'Wave Pay' }));
    expect(screen.getByRole('searchbox', { name: 'Name or need' })).toBeInTheDocument();
    expect(within(row).getByText('Senegal, Côte d’Ivoire')).toBeInTheDocument();
    expect(within(row).getByText('Verified')).toBeInTheDocument();
    expect(within(row).getByText('Updated on Nov 10, 2026')).toBeInTheDocument();
  });
});
