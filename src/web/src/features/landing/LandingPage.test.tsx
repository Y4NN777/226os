import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { components } from '../../api/schema';
import { catalogs } from '../../i18n/messages';
import { callsTo, memberSession, mockApi, problemResponse, type Routes } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';

type Article = components['schemas']['ArticleSummary'];
type Project = components['schemas']['Project'];
type Person = components['schemas']['ProfileSummary'];
type Resource = components['schemas']['Resource'];

const author = {
  id: '6f1c2a34-0000-4000-8000-000000000001',
  username: 'awa',
  display_name: 'Awa Traoré',
};
const demoAuthor = {
  id: '6f1c2a34-0000-4000-8000-000000000099',
  username: 'demo-kofi',
  display_name: 'Kofi Démo',
};

const article: Article = {
  id: '8a1c2a34-0000-4000-8000-000000000001',
  type: 'tutorial',
  title: 'Brancher Orange Money pas à pas',
  summary: 'Résumé',
  lang: 'fr',
  level: 'beginner',
  tags: ['paiement'],
  author,
  published_at: '2026-11-12T10:00:00Z',
};

const project = {
  id: '9a1c2a34-0000-4000-8000-000000000001',
  name: 'bugsecure-mcp',
  github_url: 'https://github.com/y4nn777/bugsecure-mcp',
  description: 'Serveur MCP',
  lang: 'fr',
  technologies: ['security'],
  visibility: 'public',
  owner: author,
  open_needs_count: 0,
  stage: 'active',
  license_spdx: null,
  country_code: 'BF',
  related: [],
  created_at: '2026-11-14T10:00:00Z',
  updated_at: '2026-11-14T10:00:00Z',
} as Project;

/** The n-th project of the list, with what a test needs to change. */
const projectN = (n: number, extra: Partial<Project> = {}): Project => ({
  ...project,
  id: `9a1c2a34-0000-4000-8000-00000000001${String(n)}`,
  name: `Projet ${String(n)}`,
  ...extra,
});

const person: Person = {
  username: 'awa',
  display_name: 'Awa Traoré',
  country: 'BF',
  skills: ['python', 'data'],
  github: 'awa',
};

const resource = {
  id: 'aa1c2a34-0000-4000-8000-000000000001',
  name: 'Corpus mooré',
  slug: 'corpus-moore',
  type: 'dataset',
  provenance: 'live',
  category: 'ai-language',
  provider: { name: 'Labo', slug: 'labo' },
  summary: 'Phrases relues par des locuteurs.',
  countries: ['BF'],
  sdk_languages: [],
  doc_languages: ['fr'],
  verification_status: 'verified',
  last_verified_at: '2026-11-20T10:00:00Z',
  source_count: 1,
  related: [],
  updated_at: '2026-11-21T10:00:00Z',
} as unknown as Resource;

const page = (items: unknown[]) => jsonResponse({ items, next_cursor: null });

/** A full, healthy API; each test overrides what it needs. */
function healthy(overrides: Routes = {}): Routes {
  return {
    'GET /profiles': () => page([person]),
    'GET /learn/articles': () => page([article]),
    'GET /projects': () => page([projectN(1), projectN(2, { open_needs_count: 2 })]),
    'GET /resources': () => page([resource]),
    ...overrides,
  };
}

const nothing = () => page([]);
const empty: Routes = {
  'GET /profiles': nothing,
  'GET /learn/articles': nothing,
  'GET /projects': nothing,
  'GET /resources': nothing,
};

async function open(routes: Routes = healthy()) {
  const fetchMock = mockApi(routes);
  const view = await renderApp('/');
  await screen.findByRole('heading', { level: 1 });
  const main = screen.getByRole('main');
  return { ...view, fetchMock, main: within(main), mainElement: main };
}

class FakeObserver {
  static instances: FakeObserver[] = [];
  targets: Element[] = [];
  constructor(readonly callback: IntersectionObserverCallback) {
    FakeObserver.instances.push(this);
  }
  observe(target: Element) {
    this.targets.push(target);
  }
  unobserve(target: Element) {
    this.targets = this.targets.filter((item) => item !== target);
  }
  disconnect() {
    this.targets = [];
  }
  takeRecords() {
    return [];
  }
  /** Reports every observed target as entering (true) or leaving above the viewport (false). */
  fire(isIntersecting: boolean, only?: Element[]) {
    const targets = only ?? this.targets;
    this.callback(
      targets.map((target) => ({
        isIntersecting,
        target,
        boundingClientRect: { top: isIntersecting ? 100 : -300 },
      })) as never,
      this as never,
    );
  }
  static fireAll(isIntersecting: boolean) {
    act(() => {
      for (const observer of FakeObserver.instances) observer.fire(isIntersecting);
    });
  }
}

function stubMotion(reduced: boolean) {
  FakeObserver.instances = [];
  vi.stubGlobal('IntersectionObserver', FakeObserver);
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: reduced && query.includes('prefers-reduced-motion'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    })),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const h1Fr = 'Les projets avancent mieux à plusieurs';

describe('hero', () => {
  it('states one promise, with the projects first', async () => {
    setLanguages(['fr-FR']);
    const { main } = await open();
    const heading = main.getByRole('heading', { level: 1, name: h1Fr });
    // The accent is on the last words only.
    expect(heading.querySelector('.lp-accent')).toHaveTextContent('à plusieurs');
    const hero = within(main.getByRole('region', { name: h1Fr }));
    expect(
      hero.getByText(
        'Votre projet open source mérite une équipe. IA, données, blockchain, mobile, embarqué\u00A0: montrez-le, trouvez du renfort et des gens de votre métier, dans votre pays et au-delà.',
        // The default normalizer turns the non-breaking space into a plain one.
        { normalizer: (text) => text },
      ),
    ).toBeInTheDocument();
    expect(hero.getByRole('link', { name: 'Voir les projets' })).toHaveAttribute('href', '/build');
    // Publishing needs an account: sign in first, then the projects.
    expect(hero.getByRole('link', { name: 'Publier le mien' })).toHaveAttribute(
      'href',
      '/connexion?next=%2Fbuild',
    );
  });

  it('searches the site from the hero, without an account', async () => {
    setLanguages(['fr-FR']);
    const { main, router } = await open();
    const hero = within(main.getByRole('region', { name: h1Fr }));
    const form = hero.getByRole('search', { name: 'Rechercher sur Open Stack' });
    expect(form).toHaveAttribute('action', '/recherche');
    expect(form).toHaveAttribute('method', 'get');
    const input = within(form).getByRole('searchbox', { name: 'Rechercher sur Open Stack' });
    expect(input).toHaveAttribute('name', 'q');
    expect(input).toHaveAttribute('placeholder', 'Un projet, une API, un problème');
    const user = userEvent.setup({ delay: null });
    await user.type(input, ' orange money ');
    await user.click(within(form).getByRole('button', { name: 'Rechercher' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/recherche');
    });
    expect(router.state.location.search).toEqual({ q: 'orange money' });
  });

  it('draws a decorative map, hidden from assistive technology, with threads across the continent', async () => {
    setLanguages(['fr-FR']);
    const { container } = await open();
    const globe = container.querySelector('.lp-globe svg');
    expect(globe).toHaveAttribute('aria-hidden', 'true');
    const arcs = globe?.querySelectorAll('.lp-arc').length ?? 0;
    expect(arcs).toBeGreaterThanOrEqual(25);
    expect(arcs).toBeLessThanOrEqual(35);
  });
});

describe('landing header and footer', () => {
  it('links to the five areas and both account entries, for a visitor on /', async () => {
    setLanguages(['fr-FR']);
    await open();
    const banner = within(screen.getByRole('banner'));
    expect(banner.getByRole('link', { name: 'Open Stack, accueil' })).toHaveAttribute('href', '/');
    const nav = within(banner.getByRole('navigation', { name: 'Rubriques' }));
    expect(nav.getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Projets', '/build'],
      ['Résoudre', '/solve'],
      ['Découvrir', '/discover'],
      ['Apprendre', '/apprendre'],
      ['Connect', '/connect'],
    ]);
    expect(banner.getByRole('link', { name: 'Se connecter' })).toHaveAttribute(
      'href',
      '/connexion',
    );
    expect(banner.getByRole('link', { name: 'Créer un compte' })).toHaveAttribute(
      'href',
      '/inscription',
    );
    expect(screen.queryByRole('navigation', { name: 'Barre du site' })).not.toBeInTheDocument();
  });

  it('opens the same areas from a menu button, for a narrow screen', async () => {
    setLanguages(['fr-FR']);
    const { router } = await open();
    const user = userEvent.setup({ delay: null });
    const banner = within(screen.getByRole('banner'));
    const toggle = banner.getByRole('button', { name: 'Menu' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const panel = document.getElementById(toggle.getAttribute('aria-controls') ?? '');
    expect(panel).not.toBeVisible();

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const links = within(panel as HTMLElement).getAllByRole('link');
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Projets', '/build'],
      ['Résoudre', '/solve'],
      ['Découvrir', '/discover'],
      ['Apprendre', '/apprendre'],
      ['Connect', '/connect'],
    ]);
    // The list follows its button: the next Tab is its first link.
    await user.tab();
    expect(links[0]).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(panel).not.toBeVisible();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveFocus();

    await user.click(toggle);
    await user.click(within(panel as HTMLElement).getByRole('link', { name: 'Découvrir' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/discover');
    });
  });

  it('closes the menu when the focus or the pointer goes elsewhere', async () => {
    setLanguages(['fr-FR']);
    await open();
    const user = userEvent.setup({ delay: null });
    const toggle = within(screen.getByRole('banner')).getByRole('button', { name: 'Menu' });
    await user.click(toggle);
    await user.click(screen.getByRole('heading', { level: 1 }));
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    act(() => {
      screen.getByRole('searchbox').focus();
    });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('switches the page language from the footer', async () => {
    setLanguages(['fr-FR']);
    const { main } = await open();
    const user = userEvent.setup({ delay: null });
    const languages = within(
      within(screen.getByRole('contentinfo')).getByRole('group', { name: 'Langue' }),
    );
    expect(languages.getByRole('button', { name: 'Français' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(languages.getByRole('button', { name: 'English' }));
    expect(
      await main.findByRole('heading', { level: 1, name: 'Projects move faster together' }),
    ).toBeInTheDocument();
  });

  it('switches the theme from the footer', async () => {
    setLanguages(['fr-FR']);
    await open();
    const user = userEvent.setup({ delay: null });
    const footer = within(screen.getByRole('contentinfo'));
    await user.click(footer.getByRole('button', { name: 'Thème sombre' }));
    expect(await footer.findByRole('button', { name: 'Thème clair' })).toBeInTheDocument();
  });

  it('ends on what to do next, then a footer with no private detail and no dead link', async () => {
    setLanguages(['fr-FR']);
    await open();
    const end = within(screen.getByRole('region', { name: 'Montrez ce que vous construisez.' }));
    expect(end.getByRole('link', { name: 'Créer un compte' })).toHaveAttribute(
      'href',
      '/inscription',
    );
    expect(end.getByRole('link', { name: 'Voir les projets' })).toHaveAttribute('href', '/build');
    const element = screen.getByRole('contentinfo');
    const footer = within(element);
    expect(footer.getByText('Open Stack')).toBeInTheDocument();
    expect(footer.getByRole('link', { name: /Code source/ })).toHaveAttribute(
      'href',
      'https://github.com/Y4NN777/226os',
    );
    expect(footer.getByText('Licence Apache 2.0')).toBeInTheDocument();
    expect(element.textContent).not.toMatch(
      /@|localhost|https?:\/\/|v\d+\.\d+|docker|traefik|226/i,
    );
  });

  it('is only on / for a visitor: a member and other pages keep the app chrome', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /auth/session': () => jsonResponse(memberSession) });
    const member = await renderApp('/');
    expect(
      await screen.findByRole('navigation', { name: 'Navigation principale' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Rubriques' })).not.toBeInTheDocument();
    member.unmount();

    mockApi();
    await renderApp('/discover');
    expect(await screen.findByRole('navigation', { name: 'Barre du site' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Rubriques' })).not.toBeInTheDocument();
  });

  it('opens Djéli from the round button, over the landing', async () => {
    setLanguages(['fr-FR']);
    localStorage.setItem('226os.djeliWelcomed', '1');
    await open();
    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByRole('button', { name: 'Demander à Djéli, l’agent' }));
    const panel = within(await screen.findByRole('complementary', { name: 'Djéli, l’agent' }));
    expect(await panel.findByRole('link', { name: 'Se connecter' })).toBeInTheDocument();
  });
});

describe('sections', () => {
  it('shows the projects, the people, the articles, the answers, then the catalogue', async () => {
    setLanguages(['fr-FR']);
    const { mainElement, main } = await open();
    for (const name of ['Projets à rejoindre', 'Qui construit ici', 'Modèles, données et outils']) {
      await main.findByRole('region', { name });
    }
    await main.findByRole('region', { name: 'À lire' });
    const titles = [...mainElement.querySelectorAll('section[id]')].map((s) => [
      s.id,
      s.querySelector('h1, h2')?.textContent,
    ]);
    expect(titles).toEqual([
      ['accueil', h1Fr],
      ['projets', 'Projets à rejoindre'],
      ['personnes', 'Qui construit ici'],
      ['articles', 'À lire'],
      ['reponses', 'Des réponses qui tiennent la route'],
      ['catalogue', 'Modèles, données et outils'],
    ]);
  });

  it('sends every link to a page of the site', async () => {
    setLanguages(['fr-FR']);
    const { mainElement, main } = await open();
    await main.findByRole('region', { name: 'Modèles, données et outils' });
    const links = [...mainElement.querySelectorAll('a')];
    expect(links.length).toBeGreaterThanOrEqual(8);
    for (const link of links) {
      expect(link.getAttribute('href'), link.textContent).toMatch(
        /^\/(connexion\?next=%2Fbuild$|(discover|connect|solve|apprendre|build|profils)(\/|\?|$))/,
      );
    }
  });

  it('keeps the page whole when the API has nothing: only what is not data stays', async () => {
    setLanguages(['fr-FR']);
    const { main, mainElement } = await open(healthy(empty));
    expect(
      main.getByRole('region', { name: 'Des réponses qui tiennent la route' }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect([...mainElement.querySelectorAll('section[id]')].map((s) => s.id)).toEqual([
        'accueil',
        'reponses',
      ]);
    });
  });

  it('drops only the section whose request failed, without any error banner', async () => {
    setLanguages(['fr-FR']);
    const { main } = await open(
      healthy({ 'GET /learn/articles': () => problemResponse(503, 'SERVICE_UNAVAILABLE') }),
    );
    await main.findByRole('region', { name: 'Projets à rejoindre' });
    expect(document.getElementById('articles')).toBeNull();
    expect(main.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('names four promises, none of them about payments', async () => {
    setLanguages(['fr-FR']);
    const { main } = await open();
    const why = within(main.getByRole('region', { name: 'Des réponses qui tiennent la route' }));
    expect(why.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Vérifiable',
      'Vos réalités',
      'Un pseudo suffit',
      'Travail visible',
    ]);
    expect(why.getByText(/Langues locales, données rares/)).toBeInTheDocument();
  });

  it('asks no other site for a picture', async () => {
    setLanguages(['fr-FR']);
    const { container, main } = await open();
    await main.findByRole('region', { name: 'Qui construit ici' });
    expect(container.querySelectorAll('img')).toHaveLength(0);
  });
});

describe('projects to join', () => {
  const region = async (view: Awaited<ReturnType<typeof open>>) =>
    within(await view.main.findByRole('region', { name: 'Projets à rejoindre' }));

  it('puts the projects that look for people first, and says how many requests are open', async () => {
    setLanguages(['fr-FR']);
    const projects = await region(
      await open(
        healthy({
          'GET /projects': () =>
            page([
              projectN(1),
              projectN(2, { open_needs_count: 2 }),
              projectN(3, { open_needs_count: 1, country_code: null }),
            ]),
        }),
      ),
    );
    const cards = projects.getAllByRole('article');
    expect(cards.map((card) => within(card).getByRole('heading').textContent)).toEqual([
      'Projet 2',
      'Projet 3',
      'Projet 1',
    ]);
    expect(cards[0]).toHaveTextContent('2 demandes ouvertes');
    expect(cards[0]).toHaveTextContent('Burkina Faso');
    expect(cards[1]).toHaveTextContent('1 demande ouverte');
    expect(cards[2]).toHaveTextContent('Aucune demande ouverte');
    expect(projects.getByRole('link', { name: 'Projet 2' })).toHaveAttribute(
      'href',
      `/build/${projectN(2).id}`,
    );
    expect(projects.getByRole('link', { name: 'Tous les projets' })).toHaveAttribute(
      'href',
      '/build',
    );
  });

  it('shows eight at most, and never one of a demo account', async () => {
    setLanguages(['fr-FR']);
    const projects = await region(
      await open(
        healthy({
          'GET /projects': () =>
            page([
              projectN(0, { owner: demoAuthor, name: 'Démo' }),
              ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => projectN(n)),
            ]),
        }),
      ),
    );
    expect(projects.getAllByRole('article')).toHaveLength(8);
    expect(screen.queryByText(/Démo/)).not.toBeInTheDocument();
  });
});

describe('people', () => {
  it('asks only for the members who chose to be in the directory, never the GitHub ranking', async () => {
    setLanguages(['fr-FR']);
    const external = { login: 'ranked', name: 'Personne classée', country: 'BF', rank: 1 };
    const { main, fetchMock } = await open(
      healthy({
        'GET /profiles': () =>
          jsonResponse({ items: [person], external: [external], next_cursor: null }),
      }),
    );
    const people = within(await main.findByRole('region', { name: 'Qui construit ici' }));
    const url = new URL(callsTo(fetchMock, 'GET /profiles')[0]?.url ?? 'http://x');
    expect(url.searchParams.get('source')).toBe('members');
    expect(people.getAllByRole('article')).toHaveLength(1);
    expect(screen.queryByText('Personne classée')).not.toBeInTheDocument();
  });

  it('shows what the member made public, and the projects they own', async () => {
    setLanguages(['fr-FR']);
    const { main } = await open(
      healthy({
        'GET /profiles': () =>
          page([
            person,
            { username: 'kofi', display_name: 'Kofi' },
            { username: 'demo-x', display_name: 'Compte démo' },
          ]),
      }),
    );
    await main.findByRole('region', { name: 'Projets à rejoindre' });
    const people = within(await main.findByRole('region', { name: 'Qui construit ici' }));
    const [first, second, ...others] = people.getAllByRole('article');
    expect(others).toHaveLength(0);
    expect(first).toHaveTextContent('Burkina Faso');
    expect(first).toHaveTextContent('Python');
    expect(first).toHaveTextContent('Data science');
    expect(first).toHaveTextContent('Projet 2, Projet 1');
    // By pseudonym only: this page is read by everybody.
    expect(first).not.toHaveTextContent('Traoré');
    expect(people.getByRole('link', { name: 'awa' })).toHaveAttribute('href', '/profils/awa');
    // A hidden country is not even mentioned as hidden.
    expect(second?.textContent).not.toMatch(/pays/i);
  });
});

describe('articles and catalogue', () => {
  it('shows three articles at most, each with its kind and date', async () => {
    setLanguages(['fr-FR']);
    const { main } = await open(
      healthy({
        'GET /learn/articles': () =>
          page(
            [1, 2, 3, 4].map((n) => ({ ...article, id: String(n), title: `Article ${String(n)}` })),
          ),
      }),
    );
    const articles = within(await main.findByRole('region', { name: 'À lire' }));
    expect(articles.getAllByRole('article')).toHaveLength(3);
    expect(articles.getAllByText('Mettre en œuvre')).toHaveLength(3);
    expect(articles.getByRole('link', { name: 'Article 1' })).toHaveAttribute(
      'href',
      '/apprendre/articles/1',
    );
  });

  it('shows four entries of the catalogue at most, without the demo ones', async () => {
    setLanguages(['fr-FR']);
    const { main } = await open(
      healthy({
        'GET /resources': () =>
          page([
            { ...resource, id: 'x', name: 'Entrée de démo', provenance: 'demo' },
            ...[1, 2, 3, 4, 5].map((n) => ({
              ...resource,
              id: String(n),
              name: `Fiche ${String(n)}`,
            })),
          ]),
      }),
    );
    const list = within(await main.findByRole('region', { name: 'Modèles, données et outils' }));
    expect(list.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Fiche 1',
      'Fiche 2',
      'Fiche 3',
      'Fiche 4',
    ]);
    expect(list.getAllByText('IA et langues africaines')).toHaveLength(4);
  });
});

describe('scroll reveals', () => {
  it('shows an item once it enters the screen, and keeps it', async () => {
    setLanguages(['fr-FR']);
    stubMotion(false);
    const { container } = await open();
    const items = [...container.querySelectorAll('[data-reveal]')];
    expect(items.length).toBeGreaterThanOrEqual(4);
    expect(items.every((n) => n.getAttribute('data-reveal') === 'before')).toBe(true);
    FakeObserver.fireAll(true);
    expect(items.every((n) => n.getAttribute('data-reveal') === 'in')).toBe(true);
    FakeObserver.fireAll(false);
    expect(items.every((n) => n.getAttribute('data-reveal') === 'in')).toBe(true);
  });

  it('shows what a jump down the page went past', async () => {
    setLanguages(['fr-FR']);
    stubMotion(false);
    const { container } = await open();
    FakeObserver.fireAll(false); // reported above the screen
    for (const node of container.querySelectorAll('[data-reveal]')) {
      expect(node).toHaveAttribute('data-reveal', 'in');
    }
  });

  it('staggers the items of a group', async () => {
    setLanguages(['fr-FR']);
    const { main } = await open();
    const why = main.getByRole('region', { name: 'Des réponses qui tiennent la route' });
    const delays = [...why.querySelectorAll<HTMLElement>('[data-reveal]')].map((n) =>
      n.style.getPropertyValue('--rd'),
    );
    expect(delays).toEqual(['0', '1', '2', '3']);
  });

  it('never hides anything under reduced motion', async () => {
    setLanguages(['fr-FR']);
    stubMotion(true);
    const { container } = await open();
    expect(container.querySelector('.lp-hero')).toHaveAttribute('data-motion', 'reduced');
    expect(document.querySelector('[data-reveal="before"]')).toBeNull();
  });

  it('keeps everything visible without IntersectionObserver', async () => {
    setLanguages(['fr-FR']);
    vi.stubGlobal('IntersectionObserver', undefined);
    const { main } = await open();
    expect(document.querySelector('[data-reveal="before"]')).toBeNull();
    expect(main.getByRole('heading', { level: 1 })).toBeVisible();
  });

  it('runs the hero loops only while it is on screen', async () => {
    setLanguages(['fr-FR']);
    stubMotion(false);
    const { container } = await open();
    const hero = container.querySelector('.lp-hero') as HTMLElement;
    expect(hero).toHaveAttribute('data-motion', 'full');
    const watcher = FakeObserver.instances.find((o) => o.targets.includes(hero));
    expect(watcher).toBeDefined();
    act(() => {
      watcher?.fire(false);
    });
    expect(hero).toHaveAttribute('data-live', 'false');
    act(() => {
      watcher?.fire(true);
    });
    expect(hero).toHaveAttribute('data-live', 'true');
  });
});

describe('one language per page', () => {
  const keys = Object.keys(catalogs.fr).filter((key) =>
    key.startsWith('landing.'),
  ) as (keyof typeof catalogs.fr)[];

  it.each([
    ['fr-FR', 'fr', 'en', 'Projets à rejoindre'],
    ['en-US', 'en', 'fr', 'Projects to join'],
  ] as const)('in %s, no label of the other language', async (tag, own, other, title) => {
    setLanguages([tag]);
    const { main } = await open();
    await main.findByRole('region', { name: title });
    const names = [...document.querySelectorAll('[aria-label]')].map((n) =>
      n.getAttribute('aria-label'),
    );
    const text = `${document.body.textContent}\n${names.join('\n')}`;
    expect(text).not.toMatch(/226/);
    for (const key of keys) {
      const mine = catalogs[own][key] ?? '';
      const theirs = catalogs[other][key] ?? '';
      // Skip what both share, and short nouns that are part of another word.
      if (mine.includes(theirs) || theirs.length < 8) continue;
      expect(text, key).not.toContain(theirs);
    }
  });

  it('draws a picture beside each of the four promises, silent for a screen reader', async () => {
    setLanguages(['fr-FR']);
    mockApi({});
    await renderApp('/');
    for (const name of ['Vérifiable', 'Vos réalités', 'Un pseudo suffit', 'Travail visible']) {
      const card = (await screen.findByRole('heading', { level: 3, name })).closest('.lp-promise');
      expect(card?.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    }
  });
});
