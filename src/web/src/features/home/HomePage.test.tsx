import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { components } from '../../api/schema';
import { callsTo, memberSession, mockApi, problemResponse } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import { findVisibleText, queryVisibleAlerts } from '../../test/visibleText';

type Resource = components['schemas']['Resource'];

function resource(n: string, name: string): Resource {
  return {
    id: `00000000-0000-4000-8000-00000000000${n}`,
    name,
    slug: name.toLowerCase().replace(/\s+/g, '-'),
    type: 'api',
    provenance: 'live',
    category: 'payments',
    provider: { name: `Fournisseur ${n}`, slug: `fournisseur-${n}` },
    summary: `Résumé de ${name}`,
    countries: ['BF'],
    sdk_languages: [],
    doc_languages: ['fr'],
    verification_status: 'verified',
    last_verified_at: '2026-11-01T09:00:00Z',
    source_count: 1,
    related: [],
    updated_at: '2026-11-01T09:00:00Z',
  };
}

const page = {
  items: [resource('1', 'Mobile Money Alpha'), resource('2', 'SMS Beta')],
  next_cursor: null,
};

const author = {
  id: 'a0000000-0000-4000-8000-000000000001',
  username: 'kofi',
  display_name: 'Kofi',
};

const articles = {
  items: [
    {
      id: 'a1000000-0000-4000-8000-000000000001',
      type: 'tutorial',
      title: 'Recevoir un webhook sans doublon',
      summary: 'Vérifier la signature, puis répondre vite.',
      lang: 'fr',
      level: 'intermediate',
      tags: ['webhooks'],
      author,
      published_at: '2026-11-01T09:00:00Z',
    },
  ],
  next_cursor: null,
};

const questions = {
  items: [
    {
      id: 'b1000000-0000-4000-8000-000000000001',
      title: 'Webhook non reçu après un paiement',
      body_md: 'Rien ne arrive.',
      lang: 'fr',
      tags: ['webhook', 'paiement'],
      snippets: [],
      state: 'open',
      author,
      answer_count: 0,
      vote_score: 0,
      accepted_answer_id: null,
      related: [],
      created_at: '2026-11-10T09:00:00Z',
      updated_at: '2026-11-10T09:00:00Z',
    },
  ],
  next_cursor: null,
};

const projects = {
  items: [
    {
      id: 'c1000000-0000-4000-8000-000000000001',
      name: 'momo-sdk',
      github_url: 'https://github.com/example/momo-sdk',
      description: 'Un SDK léger pour Mobile Money.',
      lang: 'fr',
      technologies: ['go', 'sdk'],
      visibility: 'public',
      owner: author,
      open_needs_count: 1,
      related: [],
      created_at: '2026-11-01T09:00:00Z',
      updated_at: '2026-11-01T09:00:00Z',
    },
  ],
  next_cursor: null,
};

type Handler = () => Response | Promise<Response>;

function signedIn(
  resources: Handler,
  others: { articles?: Handler; questions?: Handler; projects?: Handler } = {},
) {
  return mockApi({
    'GET /auth/session': () => jsonResponse(memberSession),
    'GET /resources': resources,
    'GET /learn/articles': others.articles ?? (() => jsonResponse(articles)),
    'GET /questions': others.questions ?? (() => jsonResponse(questions)),
    'GET /projects': others.projects ?? (() => jsonResponse(projects)),
  });
}

function section(name: string) {
  return screen.getByRole('region', { name });
}

describe('HomePage', () => {
  it('greets the member and lists the latest content when it knows nothing about them (FR)', async () => {
    setLanguages(['fr-FR']);
    signedIn(() => jsonResponse(page));
    await renderApp('/');
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: /^Bonjour Awa Traoré. Sur quoi bloquez-vous/,
      }),
    ).toBeInTheDocument();
    const names = screen
      .getAllByRole('heading', { level: 2 })
      .map((heading) => heading.textContent);
    expect(names).toEqual(['Dernières questions', 'À lire', 'API et outils', 'Projets']);
  });

  it('greets in English too', async () => {
    setLanguages(['en-US']);
    signedIn(() => jsonResponse(page));
    await renderApp('/');
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: /^Hello Awa Traoré. What are you stuck on/,
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Latest questions' })).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Question, error or code' })).toBeVisible();
  });

  it('shows live articles, questions and projects with links, and no demo content', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = signedIn(() => jsonResponse(page));
    await renderApp('/');
    await screen.findByRole('region', { name: 'À lire' });
    expect(
      await within(section('À lire')).findByRole('link', {
        name: 'Recevoir un webhook sans doublon',
      }),
    ).toHaveAttribute('href', '/apprendre/articles/a1000000-0000-4000-8000-000000000001');
    expect(
      await within(section('Dernières questions')).findByRole('link', {
        name: 'Webhook non reçu après un paiement',
      }),
    ).toHaveAttribute('href', '/questions/b1000000-0000-4000-8000-000000000001');
    expect(
      await within(section('Projets')).findByRole('link', { name: 'momo-sdk' }),
    ).toHaveAttribute('href', '/build/c1000000-0000-4000-8000-000000000001');
    expect(screen.queryByText('Démo')).not.toBeInTheDocument();
    for (const key of ['GET /learn/articles', 'GET /questions', 'GET /projects']) {
      const [request] = callsTo(fetchMock, key);
      expect(new URL(request?.url ?? '').searchParams.get('limit')).toBe('4');
    }
  });

  it.each([
    ['À lire', 'articles', 'Aucun article.'],
    ['Dernières questions', 'questions', 'Aucune question.'],
    ['Projets', 'projects', 'Aucun projet.'],
  ] as const)('says so when %s is empty', async (name, key, text) => {
    setLanguages(['fr-FR']);
    signedIn(() => jsonResponse(page), {
      [key]: () => jsonResponse({ items: [], next_cursor: null }),
    });
    await renderApp('/');
    const region = await screen.findByRole('region', { name });
    expect(await within(region).findByText(text)).toBeVisible();
  });

  it('keeps the page alive when one section fails, with a retry for it only', async () => {
    setLanguages(['fr-FR']);
    let calls = 0;
    signedIn(() => jsonResponse(page), {
      questions: () => {
        calls += 1;
        return calls === 1 ? problemResponse(500, 'INTERNAL_ERROR') : jsonResponse(questions);
      },
    });
    await renderApp('/');
    const region = await screen.findByRole('region', { name: 'Dernières questions' });
    const alert = await within(region).findByRole('alert');
    expect(alert).toHaveTextContent('Impossible de charger le contenu');
    expect(await within(section('Projets')).findByRole('link', { name: 'momo-sdk' })).toBeVisible();
    // Visible alerts only: the Astryx live region may mirror the announcement.
    expect(queryVisibleAlerts()).toHaveLength(1);
    await userEvent.click(within(alert).getByRole('button', { name: 'Réessayer' }));
    expect(
      await within(region).findByRole('link', { name: 'Webhook non reçu après un paiement' }),
    ).toBeVisible();
  });

  it('shows each row the prototype way: state pill, counts, meta and a "see all" link', async () => {
    setLanguages(['fr-FR']);
    signedIn(() => jsonResponse(page));
    await renderApp('/');
    const learn = within(await screen.findByRole('region', { name: 'À lire' }));
    await learn.findByRole('link', { name: 'Recevoir un webhook sans doublon' });
    expect(learn.getByText('Tutoriel')).toBeVisible();
    expect(learn.getByText('Intermédiaire')).toBeVisible();
    expect(learn.getByRole('link', { name: 'Tous les articles' })).toHaveAttribute(
      'href',
      '/apprendre',
    );

    const asked = within(section('Dernières questions'));
    await asked.findByRole('link', { name: 'Webhook non reçu après un paiement' });
    expect(asked.getByText('Sans réponse')).toBeVisible();
    expect(asked.getByText('webhook')).toBeVisible();
    // The shared avatar is decorative: the author is named in the meta line.
    expect(asked.getByText('Kofi')).toBeVisible();
    expect(asked.getByRole('link', { name: 'Toutes les questions' })).toHaveAttribute(
      'href',
      '/solve',
    );

    const catalogue = within(section('API et outils'));
    await catalogue.findByRole('link', { name: 'Mobile Money Alpha' });
    expect(catalogue.getAllByText('Vérifié')).toHaveLength(2);
    expect(catalogue.getAllByText('le 1 nov. 2026')).toHaveLength(2);
    expect(catalogue.getAllByText('BF')).toHaveLength(2);

    const built = within(section('Projets'));
    await built.findByRole('link', { name: 'momo-sdk' });
    expect(built.getByText('Ouvert')).toBeVisible();
    expect(built.getByText('1 besoin ouvert')).toBeVisible();
    expect(built.getByRole('link', { name: 'Tous les projets' })).toHaveAttribute('href', '/build');
  });

  it('never calls an unverified resource verified', async () => {
    setLanguages(['fr-FR']);
    const unverified = {
      ...resource('3', 'Carte Gamma'),
      verification_status: 'unverified' as const,
      last_verified_at: null,
    };
    signedIn(() => jsonResponse({ items: [unverified], next_cursor: null }));
    await renderApp('/');
    const catalogue = within(await screen.findByRole('region', { name: 'API et outils' }));
    await catalogue.findByRole('link', { name: 'Carte Gamma' });
    expect(catalogue.getByText('Non vérifié')).toBeVisible();
    expect(catalogue.queryByText('Vérifié')).not.toBeInTheDocument();
  });

  it('links the live catalogue entries and the catalogue index', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = signedIn(() => jsonResponse(page));
    await renderApp('/');
    const link = await screen.findByRole('link', { name: 'Mobile Money Alpha' });
    expect(link).toHaveAttribute('href', '/discover/00000000-0000-4000-8000-000000000001');
    expect(screen.getByRole('link', { name: 'SMS Beta' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Tout le catalogue' })).toHaveAttribute(
      'href',
      '/discover',
    );
    const [request] = callsTo(fetchMock, 'GET /resources');
    expect(new URL(request?.url ?? '').searchParams.get('limit')).toBe('4');
  });

  it('shows a loading state, then an error with a retry that recovers', async () => {
    setLanguages(['fr-FR']);
    let calls = 0;
    signedIn(() => {
      calls += 1;
      return calls === 1 ? problemResponse(500, 'INTERNAL_ERROR') : jsonResponse(page);
    });
    await renderApp('/');
    const alert = await within(
      await screen.findByRole('region', { name: 'API et outils' }),
    ).findByRole('alert');
    expect(alert).toHaveTextContent('Impossible de charger le contenu');
    await userEvent
      .setup({ delay: null })
      .click(within(alert).getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('link', { name: 'SMS Beta' })).toBeVisible();
  });

  it('says so when the catalogue is empty', async () => {
    setLanguages(['fr-FR']);
    signedIn(() => jsonResponse({ items: [], next_cursor: null }));
    await renderApp('/');
    expect(await findVisibleText('Aucune fiche.')).toBeVisible();
  });

  it('shows a labelled loading indicator while the catalogue loads', async () => {
    setLanguages(['fr-FR']);
    signedIn(() => new Promise<Response>(() => undefined));
    await renderApp('/');
    const region = await screen.findByRole('region', { name: 'API et outils' });
    expect(within(region).getAllByRole('status')[0]).toHaveTextContent('Chargement…');
  });

  it('searches what was typed, trimmed and capped at 100 characters', async () => {
    setLanguages(['fr-FR']);
    signedIn(() => jsonResponse(page));
    const { router } = await renderApp('/');
    const user = userEvent.setup({ delay: null });
    await user.click(await screen.findByRole('textbox', { name: 'Question, erreur ou code' }));
    await user.paste(`  ${'a'.repeat(120)}`);
    await user.click(screen.getByRole('button', { name: 'Rechercher' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/recherche');
    });
    expect(router.state.location.search).toEqual({ q: 'a'.repeat(100) });
  });

  it('takes the question to the assistant with Enter, without sending it', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = signedIn(() => jsonResponse(page));
    await renderApp('/');
    const user = userEvent.setup({ delay: null });
    const field = await screen.findByRole('textbox', { name: 'Question, erreur ou code' });
    await user.type(field, 'Erreur 401{Shift>}{Enter}{/Shift}au webhook{Enter}');
    const dock = within(await screen.findByRole('complementary', { name: 'Djéli, l’agent' }));
    expect(await dock.findByRole('textbox', { name: 'Votre message' })).toHaveValue(
      'Erreur 401\nau webhook',
    );
    expect(callsTo(fetchMock, 'POST /assistant/answers')).toHaveLength(0);
  });
});

describe('HomePage for a member with a profile', () => {
  const [open] = questions.items;
  const byMe = { ...open, id: 'b1000000-0000-4000-8000-0000000000m1', title: 'Ma question' };
  const solved = { ...open, id: 'b2', title: 'Déjà résolue', state: 'resolved' };
  const mineToo = { ...open, id: 'b3', title: 'De moi', author: { ...author, username: 'awa' } };

  function withProfile(projectsFor: (skill: string | null) => unknown) {
    return mockApi({
      'GET /auth/session': () => jsonResponse(memberSession),
      'GET /me': () =>
        jsonResponse({
          account: memberSession.user,
          profile: {
            username: 'awa',
            display_name: 'Awa Traoré',
            intent: null,
            skills: ['go', 'webhooks'],
            country: 'SN',
            languages: [],
            github: null,
            bio: null,
            open_to_collab: false,
            field_visibility: {},
            profile_visibility: 'public',
            checklist_missing: [],
          },
        }),
      'GET /resources': () => jsonResponse(page),
      'GET /learn/articles': () => jsonResponse(articles),
      'GET /projects': (request) =>
        jsonResponse(projectsFor(new URL(request.url).searchParams.get('skill'))),
      'GET /questions': (request) => {
        const query = new URL(request.url).searchParams;
        if (query.get('author') === 'awa')
          return jsonResponse({ items: [byMe], next_cursor: null });
        // The same question under two subjects, a solved one and one of the member's own.
        return jsonResponse({ items: [open, solved, mineToo], next_cursor: null });
      },
    });
  }

  it('shows their questions, where they can help, their country and their skill', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = withProfile(() => projects);
    await renderApp('/');
    const help = within(await screen.findByRole('region', { name: 'Vous pouvez aider' }));
    expect(help.getAllByRole('listitem').length).toBeGreaterThan(0);
    expect(help.getAllByRole('link', { name: open?.title ?? '' })).toHaveLength(1);
    expect(help.queryByText('Déjà résolue')).not.toBeInTheDocument();
    expect(help.queryByText('De moi')).not.toBeInTheDocument();
    expect(
      await within(section('Vos questions')).findByRole('link', { name: 'Ma question' }),
    ).toBeVisible();
    expect(section('API disponibles au Sénégal')).toBeVisible();
    expect(await screen.findByRole('region', { name: 'Projets qui cherchent go' })).toBeVisible();
    const tags = callsTo(fetchMock, 'GET /questions').map((request) =>
      new URL(request.url).searchParams.get('tag'),
    );
    expect(tags).toEqual(expect.arrayContaining(['go', 'webhooks']));
    const [resources] = callsTo(fetchMock, 'GET /resources');
    expect(new URL(resources?.url ?? '').searchParams.get('country')).toBe('SN');
  });

  it('falls back to every project when none needs their skill', async () => {
    setLanguages(['fr-FR']);
    withProfile((skill) => (skill ? { items: [], next_cursor: null } : projects));
    await renderApp('/');
    const region = await screen.findByRole('region', { name: 'Projets' });
    expect(await within(region).findByRole('link', { name: 'momo-sdk' })).toBeVisible();
  });
});
