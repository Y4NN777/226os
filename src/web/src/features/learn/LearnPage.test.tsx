import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { callsTo, memberSession, mockApi, problemResponse } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import { page, secondArticleId, series, seriesId, seriesSummary, summary } from './testFixtures';

/** A step of the series fixture; the list API returns it among the articles. */
const step = summary({ id: secondArticleId, title: 'Recevoir le webhook', type: 'tutorial' });
const first = summary({
  id: 'd0000000-0000-4000-8000-0000000000c1',
  title: 'Choisir une file de messages',
  tags: ['securite'],
});
const second = summary({
  id: 'd0000000-0000-4000-8000-0000000000c2',
  title: 'Travailler à faible débit',
  type: 'tutorial',
  tags: [],
});
const third = summary({
  id: 'd0000000-0000-4000-8000-0000000000c3',
  title: 'Mesurer une file de messages',
});

const member = { 'GET /auth/session': () => jsonResponse(memberSession) };
const base = {
  'GET /learn/articles': () => page([first, second, step]),
  'GET /learn/series': () => page([seriesSummary()]),
  [`GET /learn/series/${seriesId}`]: () => jsonResponse(series()),
};

const params = (request: Request | undefined) => new URL(request?.url ?? 'http://x').searchParams;
const articleCalls = (fetchMock: ReturnType<typeof mockApi>) =>
  callsTo(fetchMock, 'GET /learn/articles').map(params);

/** The titles of the list, in order. */
async function titles() {
  const list = await screen.findByRole('list', { name: 'Articles' });
  return within(list)
    .getAllByRole('heading', { level: 3 })
    .map((title) => title.textContent);
}

describe('LearnPage', () => {
  it('opens on one article, then lists the others, then the series with its steps', async () => {
    setLanguages(['fr-FR']);
    mockApi(base);
    await renderApp('/apprendre');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Développer à l’ère des agents' }),
    ).toBeVisible();
    const featured = await screen.findByRole('heading', { level: 2, name: first.title });
    expect(within(featured).getByRole('link')).toHaveAttribute(
      'href',
      `/apprendre/articles/${first.id}`,
    );
    const card = featured.closest('article') as HTMLElement;
    expect(within(card).getByText('Comprendre')).toBeVisible();
    expect(within(card).getByText('Fatou Diallo')).toBeVisible();
    // The other half of the card is its picture: it opens the article too, but only for a pointer.
    const picture = card.querySelector('.thumb-large')?.closest('a');
    expect(picture).toHaveAttribute('href', `/apprendre/articles/${first.id}`);
    expect(picture).toHaveAttribute('aria-hidden', 'true');
    expect(picture).toHaveAttribute('tabindex', '-1');
    expect(within(card).getAllByRole('link')).toHaveLength(2);

    // The step « Recevoir le webhook » is read in its series: the list does not repeat it.
    expect(await titles()).toEqual([second.title, 'Premiers pas avec une API de paiement']);
    const block = screen
      .getByRole('link', { name: 'Premiers pas avec une API de paiement' })
      .closest('li') as HTMLElement;
    expect(within(block).getByText('2 articles à suivre dans l’ordre.')).toBeVisible();
    const steps = within(block).getByRole('list', {
      name: 'Premiers pas avec une API de paiement',
    });
    expect(
      within(steps)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['1Créer le paiement10 min', '2Recevoir le webhook']);
  });

  it('says on a row what the article is for, its subjects and its author', async () => {
    setLanguages(['fr-FR']);
    mockApi({ ...base, 'GET /learn/articles': () => page([second, first]) });
    await renderApp('/apprendre');
    const row = (await screen.findByRole('heading', { level: 3, name: first.title })).closest(
      'li',
    ) as HTMLElement;
    expect(within(row).getByText('Comprendre')).toBeVisible();
    expect(within(row).getByText('Sécurité')).toBeVisible();
    expect(row.querySelector('.thumb[aria-hidden="true"]')).not.toBeNull();
    expect(within(row).getByText('Fatou Diallo')).toBeVisible();
    expect(within(row).queryByText('Intermédiaire')).toBeNull();
    expect(within(row).queryByText('FR')).toBeNull();
  });

  it('keeps « À suivre » and « Où s’informer » in reach, and offers writing to a member only', async () => {
    setLanguages(['fr-FR']);
    mockApi(base);
    const visitor = await renderApp('/apprendre');
    await titles();
    const main = screen.getByRole('main');
    expect(within(main).getByRole('link', { name: 'À suivre' })).toHaveAttribute(
      'href',
      '/apprendre/a-suivre',
    );
    expect(within(main).getByRole('link', { name: 'Où s’informer' })).toHaveAttribute(
      'href',
      '/apprendre/ou-s-informer',
    );
    expect(screen.queryByRole('link', { name: 'Écrire un article' })).toBeNull();
    visitor.unmount();

    mockApi({ ...base, ...member });
    await renderApp('/apprendre');
    expect(await screen.findByRole('link', { name: 'Écrire un article' })).toHaveAttribute(
      'href',
      '/ecrire',
    );
  });

  it('shows the series alone when every article is one of its steps', async () => {
    setLanguages(['fr-FR']);
    mockApi({ ...base, 'GET /learn/articles': () => page([step]) });
    await renderApp('/apprendre');
    expect(await titles()).toEqual(['Premiers pas avec une API de paiement']);
    expect(document.querySelector('.learn-featured')).toBeNull();
  });

  it('shows the only article without an empty list or filters under it', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /learn/articles': () => page([first]), 'GET /learn/series': () => page([]) });
    await renderApp('/apprendre');
    await screen.findByRole('heading', { level: 2, name: first.title });
    expect(screen.queryByRole('group', { name: 'Angle' })).toBeNull();
    expect(screen.queryByText(/^Aucun article/)).toBeNull();
  });

  it('keeps a series whose steps could not be loaded, and its articles in the list', async () => {
    setLanguages(['fr-FR']);
    mockApi({
      ...base,
      [`GET /learn/series/${seriesId}`]: () => problemResponse(500, 'INTERNAL_ERROR'),
    });
    await renderApp('/apprendre');
    expect(await titles()).toEqual([
      second.title,
      step.title,
      'Premiers pas avec une API de paiement',
    ]);
  });

  it('loads the next page with the opaque cursor of each list', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({
      ...base,
      'GET /learn/articles': (request: Request) =>
        params(request).get('cursor') === 'cur-2' ? page([third]) : page([first], 'cur-2'),
      'GET /learn/series': (request: Request) =>
        params(request).get('cursor') === 'cur-s'
          ? page([
              seriesSummary({
                id: 'e0000000-0000-4000-8000-000000000002',
                title: 'Déployer sur un VPS',
                lesson_count: 1,
              }),
            ])
          : page([seriesSummary()], 'cur-s'),
    });
    await renderApp('/apprendre');
    await titles();
    await userEvent
      .setup({ delay: null })
      .click(screen.getByRole('button', { name: 'Afficher plus' }));
    expect(await screen.findByRole('link', { name: third.title })).toBeVisible();
    const more = await screen.findByRole('link', { name: 'Déployer sur un VPS' });
    expect(
      within(more.closest('li') as HTMLElement).getByText('1 article à suivre dans l’ordre.'),
    ).toBeVisible();
    expect(callsTo(fetchMock, 'GET /learn/articles')).toHaveLength(2);
    expect(callsTo(fetchMock, 'GET /learn/series')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Afficher plus' })).toBeNull();
  });

  it('says so when nothing is published yet, without filters to clear', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /learn/articles': () => page([]), 'GET /learn/series': () => page([]) });
    await renderApp('/apprendre');
    expect(await screen.findByText('Aucun article')).toBeVisible();
    expect(screen.queryByRole('button', { name: /Effacer/ })).toBeNull();
  });

  it('shows a readable error with a retry when the articles fail to load', async () => {
    setLanguages(['fr-FR']);
    let calls = 0;
    mockApi({
      ...base,
      'GET /learn/articles': () => {
        calls += 1;
        return calls === 1 ? problemResponse(500, 'INTERNAL_ERROR') : page([first]);
      },
    });
    await renderApp('/apprendre');
    expect(await screen.findByText('Impossible de charger le contenu')).toBeVisible();
    await userEvent.setup({ delay: null }).click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('link', { name: first.title })).toBeVisible();
  });

  it('keeps the articles when the series fail to load', async () => {
    setLanguages(['fr-FR']);
    mockApi({ ...base, 'GET /learn/series': () => problemResponse(500, 'INTERNAL_ERROR') });
    await renderApp('/apprendre');
    expect(await screen.findByRole('link', { name: second.title })).toBeVisible();
    expect(await screen.findByText('Impossible de charger le contenu')).toBeVisible();
  });
});

describe('LearnPage filters', () => {
  it('filters by angle, and keeps the series that has a step of that angle', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({
      ...base,
      'GET /learn/articles': (request: Request) =>
        page(
          [first, second, step].filter(
            ({ type }) => type === (params(request).get('type') ?? type),
          ),
        ),
    });
    const user = userEvent.setup({ delay: null });
    const { router } = await renderApp('/apprendre');
    await titles();
    const angles = screen.getByRole('group', { name: 'Angle' });
    expect(
      within(angles)
        .getAllByRole('button')
        .map((chip) => chip.textContent),
    ).toEqual(['Tout', 'Comprendre', 'Mettre en œuvre']);

    await user.click(within(angles).getByRole('button', { name: 'Mettre en œuvre' }));
    await waitFor(async () => {
      expect(await titles()).toEqual([second.title, 'Premiers pas avec une API de paiement']);
    });
    expect(articleCalls(fetchMock).at(-1)?.get('type')).toBe('tutorial');
    expect(router.state.location.search).toEqual({ type: 'tutorial' });
    expect(screen.getByRole('button', { name: 'Mettre en œuvre' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.click(screen.getByRole('button', { name: 'Comprendre' }));
    await waitFor(async () => {
      expect(await titles()).toEqual([first.title]);
    });
  });

  it('offers « Expérimenter » once such an article exists', async () => {
    setLanguages(['fr-FR']);
    const experiment = {
      ...summary({ id: 'd0000000-0000-4000-8000-0000000000c4', title: 'Couper le réseau' }),
      type: 'experiment',
    };
    const fetchMock = mockApi({
      ...base,
      'GET /learn/articles': () => page([first, experiment]),
    });
    await renderApp('/apprendre');
    await titles();
    await userEvent
      .setup({ delay: null })
      .click(screen.getByRole('button', { name: 'Expérimenter' }));
    await waitFor(async () => {
      expect(await titles()).toEqual(['Couper le réseau']);
    });
    expect(articleCalls(fetchMock).at(-1)?.get('type')).toBe('experiment');
  });

  it('sends the chosen theme to both lists and keeps it in the address', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi(base);
    const user = userEvent.setup({ delay: null });
    const { router } = await renderApp('/apprendre');
    await titles();
    const theme = screen.getByRole('combobox', { name: 'Thème' });
    expect(theme).toHaveTextContent('Tous les thèmes');
    await user.click(theme);
    await user.click(await screen.findByRole('option', { name: 'Mobile et faible débit' }));
    await waitFor(() => {
      expect(articleCalls(fetchMock).at(-1)?.get('topic')).toBe('mobile');
      expect(params(callsTo(fetchMock, 'GET /learn/series').at(-1)).get('topic')).toBe('mobile');
    });
    expect(router.state.location.search).toEqual({ topic: 'mobile' });
  });

  it('honours every filter of a shared address, and clears them at once', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi(base);
    const { router } = await renderApp(
      '/apprendre?type=article&q=hmac&topic=mobile&level=advanced&lang=en',
    );
    await titles();
    const sent = articleCalls(fetchMock).find((call) => call.has('q'));
    expect(Object.fromEntries(sent?.entries() ?? [])).toEqual({
      type: 'article',
      q: 'hmac',
      topic: 'mobile',
      level: 'advanced',
      lang: 'en',
    });
    await userEvent
      .setup({ delay: null })
      .click(screen.getByRole('button', { name: 'Effacer les filtres' }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({});
    });
  });

  it('drops unknown values from the address, the old « series » type and view included', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi(base);
    await renderApp('/apprendre?type=series&view=cards&level=expert&lang=de&topic=nope&q=%20%20');
    await titles();
    expect(articleCalls(fetchMock).map((call) => [...call.keys()])).toEqual([[]]);
    expect(screen.getByRole('button', { name: 'Tout' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: /Effacer/ })).toBeNull();
  });

  it('says nothing matches, with the way back, in English too', async () => {
    setLanguages(['en-US']);
    mockApi({ 'GET /learn/articles': () => page([]), 'GET /learn/series': () => page([]) });
    const { router } = await renderApp('/apprendre?type=tutorial');
    expect(await screen.findByText('No article matches')).toBeVisible();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Building software in the age of agents' }),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Put into practice' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await userEvent
      .setup({ delay: null })
      .click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({});
    });
  });
});
