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
        name: /^Bonjour Awa Traoré. On avance sur quoi/,
      }),
    ).toBeInTheDocument();
    const names = screen
      .getAllByRole('heading', { level: 2 })
      .map((heading) => heading.textContent);
    expect(names).toEqual([
      'Projets à rejoindre',
      'À lire',
      'Dernières questions',
      'À brancher dans vos projets',
    ]);
  });

  it('weaves a cloth beside the problem, in the colours of the chosen trade, and shows Djéli', async () => {
    setLanguages(['fr-FR']);
    signedIn(() => jsonResponse(page));
    await renderApp('/');
    const hero = await screen.findByRole('region', { name: /^Bonjour Awa Traoré/ });
    const fills = () =>
      [...hero.querySelectorAll('.feed-weave rect')].map((band) => band.getAttribute('fill'));
    const before = fills();
    expect(before.length).toBeGreaterThan(5);
    expect(hero.querySelector('.feed-weave')?.closest('[aria-hidden="true"]')).not.toBeNull();
    await userEvent
      .setup({ delay: null })
      .click(within(hero).getByRole('button', { name: 'Blockchain' }));
    expect(fills()).not.toEqual(before);
    const ask = within(hero).getByRole('button', { name: 'Demander à Djéli' });
    expect(ask.querySelector('svg.dj')).not.toBeNull();
  });

  it('writes the countries of the catalogue in words, beside a cloth and not initials', async () => {
    setLanguages(['fr-FR']);
    signedIn(() =>
      jsonResponse({
        ...page,
        items: [{ ...resource('1', 'Mobile Money Alpha'), countries: ['CI', 'SN'] }],
      }),
    );
    await renderApp('/');
    const row = (await screen.findByRole('link', { name: 'Mobile Money Alpha' })).closest(
      'li',
    ) as HTMLElement;
    expect(within(row).getByText('Côte d’Ivoire, Sénégal')).toBeVisible();
    expect(within(row).queryByText('CI')).toBeNull();
    expect(row.querySelector('.feed-tile svg')).not.toBeNull();
    expect(row.querySelector('.astryx-avatar')).toBeNull();
  });

  it('greets in English too', async () => {
    setLanguages(['en-US']);
    signedIn(() => jsonResponse(page));
    await renderApp('/');
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: /^Hello Awa Traoré. What are we moving forward/,
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Latest questions' })).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Your problem' })).toBeVisible();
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
      await within(section('Projets à rejoindre')).findByRole('link', { name: 'momo-sdk' }),
    ).toHaveAttribute('href', '/build/c1000000-0000-4000-8000-000000000001');
    expect(screen.queryByText('Démo')).not.toBeInTheDocument();
    for (const [key, limit] of [
      ['GET /learn/articles', '4'],
      ['GET /questions', '4'],
      ['GET /projects', '8'],
    ] as const) {
      const [request] = callsTo(fetchMock, key);
      expect(new URL(request?.url ?? '').searchParams.get('limit')).toBe(limit);
    }
  });

  it.each([
    ['À lire', 'articles', 'Aucun article.'],
    ['Dernières questions', 'questions', 'Aucune question.'],
    ['Projets à rejoindre', 'projects', 'Aucun projet.'],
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
    expect(
      await within(section('Projets à rejoindre')).findByRole('link', { name: 'momo-sdk' }),
    ).toBeVisible();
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

    const catalogue = within(section('À brancher dans vos projets'));
    await catalogue.findByRole('link', { name: 'Mobile Money Alpha' });
    expect(catalogue.getAllByText('Vérifié')).toHaveLength(2);
    expect(catalogue.getAllByText('le 1 nov. 2026')).toHaveLength(2);
    expect(catalogue.getAllByText('Burkina Faso')).toHaveLength(2);

    const built = within(section('Projets à rejoindre'));
    await built.findByRole('link', { name: 'momo-sdk' });
    expect(built.getByText('Cherche 1 personne')).toBeVisible();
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
    const catalogue = within(
      await screen.findByRole('region', { name: 'À brancher dans vos projets' }),
    );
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
      await screen.findByRole('region', { name: 'À brancher dans vos projets' }),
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
    const region = await screen.findByRole('region', { name: 'À brancher dans vos projets' });
    expect(within(region).getAllByRole('status')[0]).toHaveTextContent('Chargement…');
  });

  it('searches what was typed, trimmed and capped at 100 characters', async () => {
    setLanguages(['fr-FR']);
    signedIn(() => jsonResponse(page));
    const { router } = await renderApp('/');
    const user = userEvent.setup({ delay: null });
    await user.click(await screen.findByRole('textbox', { name: 'Votre problème' }));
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
    const field = await screen.findByRole('textbox', { name: 'Votre problème' });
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

  function withProfile(projectsFor: (query: URLSearchParams) => unknown) {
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
      'GET /projects': (request) => jsonResponse(projectsFor(new URL(request.url).searchParams)),
      'GET /questions': (request) => {
        const query = new URL(request.url).searchParams;
        if (query.get('author') === 'awa')
          return jsonResponse({ items: [byMe], next_cursor: null });
        // The same question under two subjects, a solved one and one of the member's own.
        return jsonResponse({ items: [open, solved, mineToo], next_cursor: null });
      },
    });
  }

  it('shows their questions, where they can help and their country', async () => {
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
    const tags = callsTo(fetchMock, 'GET /questions').map((request) =>
      new URL(request.url).searchParams.get('tag'),
    );
    expect(tags).toEqual(expect.arrayContaining(['go', 'webhooks']));
    const [resources] = callsTo(fetchMock, 'GET /resources');
    expect(new URL(resources?.url ?? '').searchParams.get('country')).toBe('SN');
  });

  it('puts the projects of the member first, apart from the ones to join', async () => {
    setLanguages(['fr-FR']);
    const [other] = projects.items;
    const own = { ...other, id: 'c2', name: 'mon-projet', owner: { ...author, username: 'awa' } };
    const fetchMock = withProfile((query) => ({
      items: query.get('owner') === 'awa' ? [own] : [other, own],
      next_cursor: null,
    }));
    await renderApp('/');
    const mine = within(await screen.findByRole('region', { name: 'Vos projets' }));
    expect(mine.getByRole('link', { name: 'mon-projet' })).toHaveAttribute(
      'href',
      '/build/c2?tab=channels',
    );
    const join = within(section('Projets à rejoindre'));
    expect(await join.findByRole('link', { name: 'momo-sdk' })).toBeVisible();
    expect(join.queryByRole('link', { name: 'mon-projet' })).not.toBeInTheDocument();
    expect(screen.queryByText('Montrer votre projet')).not.toBeInTheDocument();
    const sorts = callsTo(fetchMock, 'GET /projects').map((request) =>
      new URL(request.url).searchParams.get('sort'),
    );
    expect(sorts).toContain('needs');
  });

  it('invites somebody without a project to show one', async () => {
    setLanguages(['fr-FR']);
    withProfile((query) => (query.get('owner') ? { items: [], next_cursor: null } : projects));
    await renderApp('/');
    expect(await screen.findByRole('heading', { name: 'Montrer votre projet' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Publier un projet' })).toHaveAttribute(
      'href',
      '/build',
    );
    expect(screen.queryByRole('region', { name: 'Vos projets' })).not.toBeInTheDocument();
  });

  it('puts the chosen trade first, hides nothing, and keeps the choice on the device', async () => {
    setLanguages(['fr-FR']);
    const [base] = projects.items;
    const of = (name: string, technologies: string[]) => ({
      ...base,
      id: name,
      name,
      technologies,
    });
    const all = [
      of('un-sdk', ['go']),
      of('un-contrat', ['blockchain']),
      of('un-capteur', ['embarque']),
    ];
    const fetchMock = withProfile((query) => ({
      items: query.get('owner') ? [] : all,
      next_cursor: null,
    }));
    const user = userEvent.setup({ delay: null });
    await renderApp('/');
    await screen.findByRole('link', { name: 'un-sdk' });
    const names = () =>
      within(section('Projets à rejoindre'))
        .getAllByRole('link', { name: /^un-/ })
        .map((link) => link.textContent);
    expect(names()).toEqual(['un-sdk', 'un-contrat', 'un-capteur']);

    const before = fetchMock.mock.calls.length;
    const choices = within(screen.getByRole('group', { name: 'Votre métier' }));
    expect(choices.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'IA',
      'Données',
      'Blockchain',
      'Web',
      'Mobile',
      'Embarqué',
      'Sécurité',
      'Infrastructure',
    ]);
    await user.click(choices.getByRole('button', { name: 'Blockchain' }));
    expect(names()).toEqual(['un-contrat', 'un-sdk', 'un-capteur']);
    expect(choices.getByRole('button', { name: 'Blockchain' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(localStorage.getItem('226os.trade')).toBe('blockchain');
    // The choice is nobody else's business: nothing was sent.
    expect(fetchMock.mock.calls.length).toBe(before);

    await user.click(choices.getByRole('button', { name: 'Blockchain' }));
    expect(names()).toEqual(['un-sdk', 'un-contrat', 'un-capteur']);
  });

  it('starts from the remembered trade and offers problems of that field', async () => {
    setLanguages(['fr-FR']);
    localStorage.setItem('226os.trade', 'embedded');
    withProfile(() => projects);
    const user = userEvent.setup({ delay: null });
    await renderApp('/');
    const examples = within(await screen.findByRole('list', { name: 'Exemples de problèmes' }));
    await user.click(
      examples.getByRole('button', { name: 'Mettre à jour des appareils à distance' }),
    );
    const field = screen.getByRole('textbox', { name: 'Votre problème' });
    expect(field).toHaveValue('Mettre à jour des appareils à distance');
    expect(field).toHaveFocus();
  });

  it('ignores a remembered value that is not a trade', async () => {
    setLanguages(['fr-FR']);
    localStorage.setItem('226os.trade', 'wizard');
    withProfile(() => projects);
    await renderApp('/');
    const group = within(await screen.findByRole('group', { name: 'Votre métier' }));
    expect(group.queryByRole('button', { pressed: true })).not.toBeInTheDocument();
  });
});
