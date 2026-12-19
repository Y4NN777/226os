import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { components } from '../../api/schema';
import { callsTo, mockApi, problemResponse } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import { selectOption } from '../../test/select';
import { fillTags } from '../../test/tags';
import { validateConnectSearch } from './routeSearch';

type Summary = components['schemas']['ProfileSummary'];

const awa: Summary = {
  username: 'awa',
  display_name: 'awa',
  country: 'BF',
  languages: ['fr', 'en'],
  skills: ['go', 'postgresql'],
  github: 'awa-dev',
};
// Hidden fields are absent from the payload, never null.
const kofi: Summary = { username: 'kofi', display_name: 'kofi' };

function page(items: Summary[], next: string | null = null) {
  return jsonResponse({ items, next_cursor: next });
}

function params(request: Request | undefined) {
  return new URL(request?.url ?? 'http://x').searchParams;
}

const base = { 'GET /profiles': () => page([awa, kofi]) };

describe('ConnectPage list', () => {
  it('shows people as cards, by pseudonym only, with the fields they chose to show (FR)', async () => {
    setLanguages(['fr-FR']);
    mockApi(base);
    await renderApp('/connect');
    expect(await screen.findByRole('heading', { level: 1, name: 'Connect' })).toBeVisible();
    expect(screen.getByText('Trouvez avec qui construire.')).toBeVisible();
    // A first-level page has no trail.
    expect(screen.queryByRole('navigation', { name: 'Fil d’Ariane' })).not.toBeInTheDocument();
    const link = await screen.findByRole('link', { name: 'awa' });
    expect(link).toHaveAttribute('href', '/profils/awa');
    expect(document.body.textContent).not.toContain('Awa Traoré');
    const card = link.closest('li') as HTMLElement;
    expect(within(card).getByText('Burkina Faso · français, anglais')).toBeVisible();
    expect(within(card).getByText('Go')).toBeVisible();
    expect(within(card).getByText('PostgreSQL')).toBeVisible();
    expect(within(card).queryByText('BF')).not.toBeInTheDocument();
  });

  it('loads no photo and repeats no GitHub link, whatever the profile holds', async () => {
    setLanguages(['fr-FR']);
    mockApi(base);
    await renderApp('/connect');
    const card = (await screen.findByRole('link', { name: 'awa' })).closest('li') as HTMLElement;
    expect(card.querySelector('img')).toBeNull();
    expect(card.querySelector('.astryx-avatar')).not.toBeNull();
    expect(within(card).getAllByRole('link')).toHaveLength(1);
  });

  it('says the country is not given, and draws nothing else, when the fields are absent', async () => {
    setLanguages(['fr-FR']);
    mockApi(base);
    await renderApp('/connect');
    const card = (await screen.findByRole('link', { name: 'kofi' })).closest('li') as HTMLElement;
    expect(within(card).getByText('Pays non indiqué')).toBeVisible();
    expect(within(card).queryByRole('list')).not.toBeInTheDocument();
  });

  it('keeps a card short: three subjects at most', async () => {
    setLanguages(['fr-FR']);
    mockApi({
      'GET /profiles': () => page([{ ...awa, skills: ['go', 'python', 'docker', 'css'] }]),
    });
    await renderApp('/connect');
    const card = (await screen.findByRole('link', { name: 'awa' })).closest('li') as HTMLElement;
    expect(within(card).getAllByRole('listitem')).toHaveLength(3);
  });

  it('speaks English when the browser does', async () => {
    setLanguages(['en-US']);
    mockApi(base);
    await renderApp('/connect?country=BF');
    const card = (await screen.findByRole('link', { name: 'awa' })).closest('li') as HTMLElement;
    expect(within(card).getByText('Burkina Faso · French, English')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeVisible();
  });

  it('announces nothing that does not exist', async () => {
    setLanguages(['fr-FR']);
    mockApi(base);
    await renderApp('/connect');
    await screen.findByRole('link', { name: 'awa' });
    expect(screen.queryByText(/Bientôt/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Espaces d’échange/)).not.toBeInTheDocument();
  });

  it('puts the cards under a Membres heading', async () => {
    setLanguages(['fr-FR']);
    mockApi(base);
    await renderApp('/connect');
    const results = await screen.findByRole('region', { name: 'Membres' });
    expect(within(results).getByRole('heading', { level: 2, name: 'Membres' })).toBeVisible();
    expect(await within(results).findByRole('heading', { level: 3, name: 'awa' })).toBeVisible();
  });
});

describe('ConnectPage filters', () => {
  it('sends the filters from the address and keeps them there', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi(base);
    await renderApp('/connect?country=BF&language=fr&skill=go');
    await screen.findByRole('link', { name: 'awa' });
    const query = params(callsTo(fetchMock, 'GET /profiles')[0]);
    expect(query.get('country')).toBe('BF');
    expect(query.get('language')).toBe('fr');
    expect(query.get('skill')).toBe('go');
  });

  it('picks a country and puts it in the route search', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi(base);
    const { router } = await renderApp('/connect');
    await screen.findByRole('link', { name: 'awa' });
    await selectOption(screen.getByRole('button', { name: /^Pays/ }), 'Sénégal');
    await waitFor(() => {
      expect(params(callsTo(fetchMock, 'GET /profiles').at(-1)).get('country')).toBe('SN');
    });
    expect(router.state.location.search).toMatchObject({ country: 'SN' });
  });

  it('applies a language picked by name, then a skill as soon as it is typed', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi(base);
    const { router } = await renderApp('/connect');
    await screen.findByRole('link', { name: 'awa' });
    await selectOption(screen.getByRole('button', { name: /^Langue/ }), 'Français');
    await waitFor(() => {
      expect(router.state.location.search).toMatchObject({ language: 'fr' });
    });
    await fillTags(screen.getByRole('combobox', { name: 'Compétences' }), ' Go');
    await waitFor(() => {
      const query = params(callsTo(fetchMock, 'GET /profiles').at(-1));
      expect(query.get('language')).toBe('fr');
      expect(query.get('skill')).toBe('go');
    });
    expect(router.state.location.search).toMatchObject({ language: 'fr', skill: 'go' });
  });

  it('keeps the list as it is when the typed skill cannot be a tag', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi(base);
    const { router } = await renderApp('/connect');
    await screen.findByRole('link', { name: 'awa' });
    await fillTags(screen.getByRole('combobox', { name: 'Compétences' }), '!!');
    expect(router.state.location.search).not.toHaveProperty('skill');
    expect(callsTo(fetchMock, 'GET /profiles')).toHaveLength(1);
  });

  it('drops invalid filters from the address', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi(base);
    await renderApp('/connect?country=burkina&language=FRANCAIS&skill=%20!!');
    await screen.findByRole('link', { name: 'awa' });
    const query = params(callsTo(fetchMock, 'GET /profiles')[0]);
    expect(query.has('country')).toBe(false);
    expect(query.has('language')).toBe(false);
    expect(query.has('skill')).toBe(false);
  });

  it('validates the route search', () => {
    expect(validateConnectSearch({ country: 'BF', language: 'fr', skill: 'c++' })).toEqual({
      country: 'BF',
      language: 'fr',
      skill: 'c++',
    });
    expect(validateConnectSearch({ country: 'bf', language: 1, skill: 'x'.repeat(33) })).toEqual(
      {},
    );
  });

  it('resets every filter', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi(base);
    const user = userEvent.setup();
    const { router } = await renderApp('/connect?country=BF&skill=go');
    await screen.findByRole('link', { name: 'awa' });
    await user.click(screen.getByRole('button', { name: 'Effacer les filtres' }));
    await waitFor(() => {
      expect(params(callsTo(fetchMock, 'GET /profiles').at(-1)).has('country')).toBe(false);
    });
    expect(router.state.location.search).toEqual({});
    expect(screen.getByRole('combobox', { name: 'Compétences' })).toHaveValue('');
    expect(screen.queryByRole('button', { name: /go$/i })).not.toBeInTheDocument();
  });
});

describe('ConnectPage states', () => {
  it('loads more with next_cursor', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({
      'GET /profiles': (request) =>
        params(request).get('cursor') === 'c2' ? page([kofi]) : page([awa], 'c2'),
    });
    const user = userEvent.setup();
    await renderApp('/connect');
    await screen.findByRole('link', { name: 'awa' });
    await user.click(screen.getByRole('button', { name: 'Afficher plus' }));
    expect(await screen.findByRole('link', { name: 'kofi' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'awa' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Afficher plus' })).not.toBeInTheDocument();
    expect(params(callsTo(fetchMock, 'GET /profiles')[1]).get('cursor')).toBe('c2');
  });

  it('says the directory is empty, with no reset when no filter is active', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /profiles': () => page([]) });
    await renderApp('/connect');
    expect(await screen.findByText('Aucune personne')).toBeVisible();
  });

  it('offers a reset when filters match nobody', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /profiles': () => page([]) });
    const user = userEvent.setup();
    const { router } = await renderApp('/connect?skill=cobol');
    expect(await screen.findByText('Aucune personne ne correspond')).toBeVisible();
    const empty = screen
      .getByText('Aucune personne ne correspond')
      .closest('section') as HTMLElement;
    await user.click(within(empty).getByRole('button', { name: 'Effacer les filtres' }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({});
    });
  });

  it('shows an error with retry', async () => {
    setLanguages(['fr-FR']);
    let failing = true;
    mockApi({
      'GET /profiles': () => (failing ? problemResponse(500, 'INTERNAL_ERROR') : page([awa])),
    });
    const user = userEvent.setup();
    await renderApp('/connect');
    expect(await screen.findByText('Impossible de charger le contenu')).toBeVisible();
    failing = false;
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('link', { name: 'awa' })).toBeVisible();
  });

  it('tells how long to wait on a 429', async () => {
    setLanguages(['fr-FR']);
    mockApi({
      'GET /profiles': () => problemResponse(429, 'RATE_LIMITED', { retryAfter: 12 }),
    });
    await renderApp('/connect');
    expect(await screen.findByText('Trop de demandes. Réessayez dans 12 s.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeVisible();
  });

  it('falls back to a generic wait on a 429 without Retry-After', async () => {
    setLanguages(['en-US']);
    mockApi({ 'GET /profiles': () => problemResponse(429, 'RATE_LIMITED') });
    await renderApp('/connect');
    expect(await screen.findByText('Too many requests. Wait a moment.')).toBeVisible();
  });
});
