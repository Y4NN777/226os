import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockApi, problemResponse } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import { articleId, secondArticleId, series, seriesId } from './testFixtures';

const route = (body: unknown) => ({ [`GET /learn/series/${seriesId}`]: () => jsonResponse(body) });

describe('SeriesPage', () => {
  it('lists the steps in order, each linking to its article', async () => {
    setLanguages(['fr-FR']);
    mockApi(route(series()));
    await renderApp(`/apprendre/suites/${seriesId}`);

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Premiers pas avec une API de paiement',
      }),
    ).toBeVisible();
    const steps = within(screen.getByRole('list', { name: 'Étapes' })).getAllByRole('listitem');
    expect(steps).toHaveLength(2);
    const first = within(steps[0] as HTMLElement).getByRole('link', {
      name: /Créer le paiement/,
    });
    expect(first).toHaveAttribute('href', `/apprendre/articles/${articleId}`);
    expect(within(steps[0] as HTMLElement).getByText('10 min')).toBeVisible();
    expect(
      within(steps[1] as HTMLElement).getByRole('link', { name: /Recevoir le webhook/ }),
    ).toHaveAttribute('href', `/apprendre/articles/${secondArticleId}`);
    expect(screen.getByRole('link', { name: 'Fatou Diallo' })).toHaveAttribute(
      'href',
      '/profils/fatou',
    );
  });

  it('still opens from its old address', async () => {
    setLanguages(['fr-FR']);
    mockApi(route(series()));
    await renderApp(`/apprendre/formations/${seriesId}`);
    expect(await screen.findByRole('list', { name: 'Étapes' })).toBeVisible();
  });

  it('says it is articles to follow in order and starts at the first one', async () => {
    setLanguages(['fr-FR']);
    mockApi(route(series()));
    await renderApp(`/apprendre/suites/${seriesId}`);
    const heading = await screen.findByRole('heading', { level: 1 });
    const hero = heading.closest('header') as HTMLElement;
    expect(within(hero).getByText('2 articles à suivre dans l’ordre.')).toBeVisible();
    expect(hero).not.toHaveTextContent(/Débutant|Français/);
    expect(screen.getByRole('link', { name: 'Commencer' })).toHaveAttribute(
      'href',
      `/apprendre/articles/${articleId}`,
    );
  });

  it('says « 0 article » in the singular, as French does, and offers no start without a step', async () => {
    setLanguages(['fr-FR']);
    mockApi(route(series({ lessons: [] })));
    await renderApp(`/apprendre/suites/${seriesId}`);
    await screen.findByRole('heading', { level: 1 });
    expect(screen.getByText('0 article à suivre dans l’ordre.')).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Commencer' })).toBeNull();
  });

  it('adds up the duration when every step has one', async () => {
    setLanguages(['fr-FR']);
    const base = series();
    mockApi(
      route(
        series({
          lessons: base.lessons.map((lesson) => ({ ...lesson, duration_minutes: 45 })),
        }),
      ),
    );
    await renderApp(`/apprendre/suites/${seriesId}`);
    const heading = await screen.findByRole('heading', { level: 1 });
    const hero = heading.closest('header') as HTMLElement;
    expect(within(hero).getByText('1 h 30')).toBeInTheDocument();
  });

  it('renders no section for the always-empty tags and related', async () => {
    setLanguages(['fr-FR']);
    mockApi(route(series({ tags: [], related: [] })));
    await renderApp(`/apprendre/suites/${seriesId}`);
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('heading', { name: 'Contenus liés' })).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Étiquettes' })).not.toBeInTheDocument();
  });

  it('says the series does not exist on a 404', async () => {
    setLanguages(['fr-FR']);
    mockApi({ [`GET /learn/series/${seriesId}`]: () => problemResponse(404, 'NOT_FOUND') });
    await renderApp(`/apprendre/suites/${seriesId}`);
    expect(await screen.findByText('Série introuvable')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Retour à Apprendre' })).toHaveAttribute(
      'href',
      '/apprendre',
    );
  });

  it('shows a readable error with a retry on another failure', async () => {
    setLanguages(['en-US']);
    mockApi({ [`GET /learn/series/${seriesId}`]: () => problemResponse(500, 'INTERNAL_ERROR') });
    await renderApp(`/apprendre/suites/${seriesId}`);
    expect(await screen.findByText('Could not load the content')).toBeVisible();
  });
});
