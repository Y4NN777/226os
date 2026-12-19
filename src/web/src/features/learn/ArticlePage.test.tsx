import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockApi, problemResponse } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import {
  article,
  articleId,
  page,
  secondArticleId,
  series,
  seriesId,
  seriesSummary,
  summary,
} from './testFixtures';
import userEvent from '@testing-library/user-event';

const ids = {
  question: 'b0000000-0000-4000-8000-0000000000q1',
  resource: 'c0000000-0000-4000-8000-0000000000r1',
  project: 'c0000000-0000-4000-8000-0000000000p1',
  article: 'd0000000-0000-4000-8000-0000000000a9',
  series: 'e0000000-0000-4000-8000-0000000000s1',
};

const linked = article({
  related: [
    { type: 'question', id: ids.question, title: 'Webhook non reçu' },
    { type: 'resource', id: ids.resource, title: 'Wave Pay' },
    { type: 'project', id: ids.project, title: 'Passerelle SMS' },
    { type: 'article', id: ids.article, title: 'Signer une requête' },
    { type: 'series', id: ids.series, title: 'Paiement pas à pas' },
  ],
});

const route = (body: unknown) => ({
  [`GET /learn/articles/${articleId}`]: () => jsonResponse(body),
});

describe('ArticlePage', () => {
  it('shows the article in its original language with the byline', async () => {
    setLanguages(['en-US']);
    mockApi(route(article({ lang: 'fr' })));
    await renderApp(`/apprendre/articles/${articleId}`);

    const heading = await screen.findByRole('heading', {
      level: 1,
      name: 'Vérifier un webhook signé',
    });
    const content = heading.closest('[lang]');
    expect(content).toHaveAttribute('lang', 'fr');
    expect(within(content as HTMLElement).getByText('HMAC')).toBeInTheDocument();
    // The woven banner comes first, before the title.
    const banner = heading.previousElementSibling;
    expect(banner).toHaveClass('thumb-large', 'is-banner');
    expect(banner).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('link', { name: 'Fatou Diallo' })).toHaveAttribute(
      'href',
      '/profils/fatou',
    );
  });

  it('names an author known by a pseudonym once, as the link to the profile', async () => {
    setLanguages(['en-US']);
    mockApi(route(article({ author: { ...article().author, display_name: 'fatou' } })));
    await renderApp(`/apprendre/articles/${articleId}`);
    expect(await screen.findByRole('link', { name: 'fatou' })).toHaveAttribute(
      'href',
      '/profils/fatou',
    );
    expect(screen.queryByText('@fatou')).toBeNull();
  });

  it('keeps an article readable once its author is gone, without a profile link', async () => {
    setLanguages(['en-US']);
    const author = {
      id: '00000000-0000-0000-0000-000000000000',
      username: 'deleted-account',
      display_name: 'Membre supprimé',
      deleted: true,
    };
    mockApi(route(article({ author })));
    await renderApp(`/apprendre/articles/${articleId}`);
    expect(await screen.findByText('Deleted member')).toBeVisible();
    expect(document.querySelector('a[href^="/profils/"]')).toBeNull();
    expect(document.body.textContent).not.toContain('deleted-account');
  });

  it('heads the article with its angle, its subjects, its author and its date', async () => {
    setLanguages(['fr-FR']);
    mockApi(
      route(
        article({
          author: { ...article().author, country: 'SN' },
          published_at: '2026-11-12T09:00:00Z',
        }),
      ),
    );
    await renderApp(`/apprendre/articles/${articleId}`);
    const heading = await screen.findByRole('heading', { level: 1 });
    const head = heading.closest('header') as HTMLElement;
    expect(within(head).getByText('Comprendre')).toBeVisible();
    expect(
      within(within(head).getByRole('list', { name: 'Étiquettes' })).getByText('Go'),
    ).toBeVisible();
    // Level, language code and country are not on the page.
    expect(head).not.toHaveTextContent(/Intermédiaire|Français|Sénégal/);
    const trail = screen.getByRole('navigation', { name: 'Fil d’Ariane' });
    expect(within(trail).getByRole('link', { name: 'Apprendre' })).toHaveAttribute(
      'href',
      '/apprendre',
    );
    expect(within(trail).getByRole('link', { name: 'Comprendre' })).toHaveAttribute(
      'href',
      '/apprendre?type=article',
    );
    expect(within(head).getByText('12 nov. 2026')).toHaveAttribute(
      'datetime',
      '2026-11-12T09:00:00Z',
    );
    expect(within(head).getByText('Calculer le HMAC et comparer en temps constant.')).toBeVisible();
  });

  it('shows code blocks with a copy button, the keywords and an outline', async () => {
    setLanguages(['fr-FR']);
    mockApi(
      route(
        article({
          body_md:
            '## Lire le corps brut\n\nLisez les octets.\n\n```go\nbody, err := io.ReadAll(r.Body)\n```\n\n## Comparer\n\nEn temps constant.',
        }),
      ),
    );
    await renderApp(`/apprendre/articles/${articleId}`);
    await screen.findByRole('heading', { level: 1, name: 'Vérifier un webhook signé' });
    // Highlighting splits the code into tokens: match the code element by its whole text.
    expect(
      screen.getAllByText(
        (_, element) =>
          element?.tagName === 'CODE' &&
          element.textContent.includes('body, err := io.ReadAll(r.Body)'),
      ).length,
    ).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Copier le code' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Lire le corps brut' })).toBeVisible();
    const tags = screen.getByRole('list', { name: 'Étiquettes' });
    expect(within(tags).getByText('webhook')).toBeInTheDocument();
    expect(within(tags).getByText('Go')).toBeInTheDocument();
    const contents = screen.getByRole('navigation', { name: 'Sommaire' });
    const id = screen.getByRole('heading', { level: 2, name: 'Comparer' }).id;
    expect(id).not.toBe('');
    expect(within(contents).getByRole('link', { name: 'Comparer' })).toHaveAttribute(
      'href',
      `#${id}`,
    );
  });

  it('marks English content as English inside a French interface', async () => {
    setLanguages(['fr-FR']);
    mockApi(route(article({ lang: 'en', title: 'Verifying a signed webhook' })));
    await renderApp(`/apprendre/articles/${articleId}`);
    const heading = await screen.findByRole('heading', {
      level: 1,
      name: 'Verifying a signed webhook',
    });
    expect(heading.closest('[lang]')).toHaveAttribute('lang', 'en');
    const author = screen.getByRole('link', { name: 'Fatou Diallo' });
    expect(author).toHaveAttribute('href', '/profils/fatou');
    expect(author.closest('[lang]')).toHaveAttribute('lang', 'fr');
  });

  it('renders resolved links as links to their pages', async () => {
    setLanguages(['fr-FR']);
    mockApi(route(linked));
    await renderApp(`/apprendre/articles/${articleId}`);
    await screen.findByRole('heading', { level: 1, name: 'Vérifier un webhook signé' });

    expect(screen.getByRole('link', { name: 'Question liée Webhook non reçu' })).toHaveAttribute(
      'href',
      `/questions/${ids.question}`,
    );
    expect(screen.getByRole('link', { name: 'Fiche Wave Pay' })).toHaveAttribute(
      'href',
      `/discover/${ids.resource}`,
    );
    expect(screen.getByRole('link', { name: 'Projet Passerelle SMS' })).toHaveAttribute(
      'href',
      `/build/${ids.project}`,
    );
    expect(screen.getByRole('link', { name: 'Article Signer une requête' })).toHaveAttribute(
      'href',
      `/apprendre/articles/${ids.article}`,
    );
    expect(
      screen.getByRole('link', { name: 'Série d’articles Paiement pas à pas' }),
    ).toHaveAttribute('href', `/apprendre/suites/${ids.series}`);
  });

  it('ends with the ways on, and opens the question form with the article linked', async () => {
    setLanguages(['fr-FR']);
    mockApi(route(article()));
    await renderApp(`/apprendre/articles/${articleId}`);
    expect(
      await screen.findByRole('link', {
        name: /^Un cas différent chez vous.\? Trouver une solution$/,
      }),
    ).toHaveAttribute('href', `/solve?link=article:${articleId}`);
    expect(screen.queryByText('Poser une question')).toBeNull();
  });

  it('leads to the two closest articles, by subject then by angle', async () => {
    setLanguages(['fr-FR']);
    const other = (id: string, title: string, tags: string[], type: 'article' | 'tutorial') =>
      summary({ id: `d0000000-0000-4000-8000-0000000000${id}`, title, tags, type });
    mockApi({
      ...route(article()),
      'GET /learn/series': () => page([]),
      'GET /learn/articles': () =>
        page([
          summary(),
          other('d1', 'Sans rapport', [], 'article'),
          other('d2', 'Autre angle', [], 'tutorial'),
          other('d3', 'Même sujet', ['go'], 'article'),
        ]),
    });
    await renderApp(`/apprendre/articles/${articleId}`);
    expect(await screen.findByRole('link', { name: 'Comprendre Même sujet' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Mettre en œuvre Autre angle' })).toBeVisible();
    expect(screen.queryByText('Sans rapport')).toBeNull();
  });

  it('shows the series a step belongs to, and leads to the next step', async () => {
    setLanguages(['fr-FR']);
    mockApi({
      ...route(article()),
      'GET /learn/series': () => page([seriesSummary()]),
      [`GET /learn/series/${seriesId}`]: () => jsonResponse(series()),
    });
    await renderApp(`/apprendre/articles/${articleId}`);
    const steps = await screen.findByRole('list', { name: 'Étapes' });
    const links = within(steps).getAllByRole('link');
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute('aria-current', 'page');
    expect(links[1]).not.toHaveAttribute('aria-current');
    expect(
      screen.getByRole('link', { name: 'Article suivant Recevoir le webhook' }),
    ).toHaveAttribute('href', `/apprendre/articles/${secondArticleId}`);
  });

  it('opens Djéli about the page, and copies the address', async () => {
    setLanguages(['fr-FR']);
    mockApi(route(article()));
    const user = userEvent.setup({ delay: null });
    await renderApp(`/apprendre/articles/${articleId}`);
    await user.click(await screen.findByRole('button', { name: 'Partager' }));
    expect(await screen.findByText('Lien copié.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Demander à Djéli' }));
    expect(await screen.findByRole('complementary', { name: /Djéli/ })).toBeVisible();
  });

  it('says the article does not exist on a 404', async () => {
    setLanguages(['fr-FR']);
    mockApi({ [`GET /learn/articles/${articleId}`]: () => problemResponse(404, 'NOT_FOUND') });
    await renderApp(`/apprendre/articles/${articleId}`);
    expect(await screen.findByText('Article introuvable')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Retour à Apprendre' })).toHaveAttribute(
      'href',
      '/apprendre',
    );
  });

  it('shows a readable error with a retry on another failure', async () => {
    setLanguages(['fr-FR']);
    mockApi({ [`GET /learn/articles/${articleId}`]: () => problemResponse(500, 'INTERNAL_ERROR') });
    await renderApp(`/apprendre/articles/${articleId}`);
    expect(await screen.findByText('Impossible de charger le contenu')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeVisible();
  });
});
