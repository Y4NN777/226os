import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { components } from '../../api/schema';
import { callsTo, memberSession, mockApi, problemResponse } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';

type AssistantAnswer = components['schemas']['AssistantAnswer'];

const SEARCH = {
  query: 'momo',
  groups: { resources: { items: [], has_more: false } },
};

const answered: AssistantAnswer = {
  outcome: 'answered',
  generated_by: 'ai',
  lang: 'fr',
  answer:
    'Utilisez le bac à sable [1].\nPuis testez <b>les webhooks</b> avec <img src=x onerror=alert(1)>.',
  how_to_verify: 'Relisez la documentation du fournisseur.',
  sources: [
    {
      type: 'resource',
      id: '7a1c2a34-0000-4000-8000-0000000000a1',
      title: 'API Mobile Money',
      url: '/discover/7a1c2a34-0000-4000-8000-0000000000a1',
      published_at: null,
    },
    {
      type: 'article',
      id: '7a1c2a34-0000-4000-8000-0000000000c1',
      title: 'Guide externe',
      url: 'https://docs.example.org/guide',
      published_at: null,
    },
  ],
};

const noSource: AssistantAnswer = {
  outcome: 'no_source',
  generated_by: 'ai',
  lang: 'fr',
  answer: 'Aucune source publiée ne correspond.',
  how_to_verify: 'Cherchez dans le catalogue.',
  sources: [],
  search_url: '/recherche?q=momo',
};

function member(extra: Record<string, () => Response> = {}) {
  return mockApi({
    'GET /auth/session': () => jsonResponse(memberSession),
    'GET /search': () => jsonResponse(SEARCH),
    ...extra,
  });
}

/** Opens the panel from the search page, with the query ready to send. */
async function openDock(label: string | RegExp = /^Demander\u00A0: «\u00A0momo/) {
  const user = userEvent.setup({ delay: null });
  await user.click(await screen.findByRole('button', { name: label }));
  const dock = within(await screen.findByRole('complementary', { name: 'Assistant' }));
  return { user, dock };
}

async function send(from: Awaited<ReturnType<typeof openDock>>, name = 'Envoyer') {
  await from.user.click(await from.dock.findByRole('button', { name }));
  return from.dock;
}

beforeEach(() => {
  setLanguages(['fr-FR']);
  Element.prototype.scrollIntoView = vi.fn();
});

describe('Assistant', () => {
  it('shows the Google notice with the question ready, and sends nothing by itself', async () => {
    const fetchMock = member();
    await renderApp('/recherche?q=momo');
    const { dock } = await openDock();
    expect(await dock.findByText(/envoyée à Google \(AI Studio\)/)).toBeVisible();
    expect(dock.getByText(/avec des contenus publics, rien d’autre/)).toBeVisible();
    expect(dock.getByRole('textbox', { name: 'Votre message' })).toHaveValue('momo');
    expect(callsTo(fetchMock, 'POST /assistant/answers')).toHaveLength(0);
  });

  it('posts the message with the CSRF token as a JSON body', async () => {
    const fetchMock = member({ 'POST /assistant/answers': () => jsonResponse(answered) });
    await renderApp('/recherche?q=momo');
    const dock = await send(await openDock());
    await dock.findByText('Comment vérifier');
    const [request] = callsTo(fetchMock, 'POST /assistant/answers');
    expect(request?.headers.get('X-CSRF-Token')).toBe('csrf-member');
    expect(await request?.json()).toEqual({ question: 'momo', lang: 'fr' });
  });

  it('refuses a message shorter than 3 characters, with the Enter key too', async () => {
    const fetchMock = member();
    await renderApp('/parametres');
    const { user, dock } = await openDock('Ouvrir l’assistant');
    const field = await dock.findByRole('textbox', { name: 'Votre message' });
    await user.type(field, 'mo{Enter}');
    expect(dock.getByText('3 caractères minimum.')).toBeVisible();
    expect(dock.getByRole('button', { name: 'Envoyer' })).toHaveAttribute('aria-disabled', 'true');
    expect(callsTo(fetchMock, 'POST /assistant/answers')).toHaveLength(0);
  });

  it('keeps the conversation, each message sent on its own', async () => {
    const fetchMock = member({ 'POST /assistant/answers': () => jsonResponse(answered) });
    await renderApp('/recherche?q=momo');
    const { user, dock } = await openDock();
    await send({ user, dock });
    await dock.findByText('Comment vérifier');
    await user.type(dock.getByRole('textbox', { name: 'Votre message' }), 'Et en test ?{Enter}');
    await waitFor(() => {
      expect(dock.getAllByText('Comment vérifier')).toHaveLength(2);
    });
    const bodies = await Promise.all(
      callsTo(fetchMock, 'POST /assistant/answers').map((request) => request.json()),
    );
    expect(bodies).toEqual([
      { question: 'momo', lang: 'fr' },
      { question: 'Et en test ?', lang: 'fr' },
    ]);
    await user.click(dock.getByRole('button', { name: 'Nouvelle conversation' }));
    expect(dock.queryByText('Comment vérifier')).not.toBeInTheDocument();
  });

  it('renders the answer with its AI label, sources and checks, without any vote or link of its own', async () => {
    const answer = `${answered.answer}\n\n[piège](https://evil.example) ![x](https://evil.example/p.png)`;
    member({ 'POST /assistant/answers': () => jsonResponse({ ...answered, answer }) });
    const { container } = await renderApp('/recherche?q=momo');
    const dock = await send(await openDock());
    expect(await dock.findByText(/Utilisez le bac à sable/)).toBeInTheDocument();
    expect(dock.getByText('IA')).toBeVisible();
    expect(dock.getByText('Réponse générée par une IA, à vérifier.')).toBeVisible();
    expect(dock.getByRole('heading', { level: 3, name: 'Comment vérifier' })).toBeInTheDocument();
    expect(dock.getByText('Relisez la documentation du fournisseur.')).toBeInTheDocument();
    const internal = dock.getByRole('link', { name: 'API Mobile Money' });
    expect(internal).toHaveAttribute('href', '/discover/7a1c2a34-0000-4000-8000-0000000000a1');
    const external = dock.getByRole('link', { name: /Guide externe/ });
    expect(external).toHaveAttribute('target', '_blank');
    expect(external.getAttribute('rel')).toContain('noopener');
    expect(
      dock.queryByRole('button', { name: /voter|vote|accepter|accept|résolu|solved/i }),
    ).toBeNull();
    // Neither raw HTML, nor a link or an image written by the model.
    expect(dock.getByText(/piège/).closest('a')).toBeNull();
    expect(container.querySelector('.assistant img, .assistant b')).toBeNull();
  });

  it.each([
    ['fr-FR', /^Demander/, 'Envoyer', '2 novembre 2026', 'Publié le 2 novembre 2026', 'Non daté'],
    ['en-US', /^Ask: “momo/, 'Send', '2 November 2026', 'Published 2 November 2026', 'Undated'],
  ])(
    'dates each source in %s, or says it has no date',
    async (lang, opener, go, day, line, none) => {
      setLanguages([lang]);
      const [first] = answered.sources;
      const sources = [
        { ...first, title: 'Projet Lumière', published_at: '2026-11-02T10:00:00Z' },
        { ...first, id: '7a1c2a34-0000-4000-8000-0000000000c2', title: 'Guide webhooks' },
      ];
      member({ 'POST /assistant/answers': () => jsonResponse({ ...answered, sources }) });
      await renderApp('/recherche?q=momo');
      const dock = await send(await openDock(opener), go);
      const date = await dock.findByText(day);
      expect(date.closest('time')).toHaveAttribute('datetime', '2026-11-02T10:00:00Z');
      expect(date.parentElement?.textContent).toBe(line);
      expect(dock.getByText(none)).toBeInTheDocument();
    },
  );

  it('refuses clearly without a source, with the results and the community as ways on', async () => {
    member({ 'POST /assistant/answers': () => jsonResponse(noSource) });
    await renderApp('/recherche?q=momo');
    const dock = await send(await openDock());
    expect(await dock.findByText(/Aucune source pour répondre/)).toBeInTheDocument();
    expect(dock.getByRole('link', { name: 'Voir les résultats' })).toHaveAttribute(
      'href',
      '/recherche?q=momo',
    );
    expect(dock.getByRole('link', { name: 'Poser la question' })).toHaveAttribute(
      'href',
      '/solve#ask',
    );
    expect(dock.queryByText('Comment vérifier')).toBeNull();
  });

  it('says how long to wait on 429, and why on an unverified email', async () => {
    member({
      'POST /assistant/answers': () => problemResponse(429, 'RATE_LIMITED', { retryAfter: 42 }),
    });
    const view = await renderApp('/recherche?q=momo');
    const dock = await send(await openDock());
    expect(await dock.findByText(/Réessayez dans 42 s/)).toBeInTheDocument();
    expect(dock.getByRole('textbox', { name: 'Votre message' })).toBeInTheDocument();
    view.unmount();

    member({ 'POST /assistant/answers': () => problemResponse(403, 'EMAIL_NOT_VERIFIED') });
    await renderApp('/recherche?q=momo');
    const second = await send(await openDock());
    expect(await second.findByText('Confirmez d’abord votre adresse e-mail.')).toBeInTheDocument();
  });

  it('on 503 says it is unavailable, never retries, and stays closed until Retry-After', async () => {
    const fetchMock = member({
      'POST /assistant/answers': () =>
        problemResponse(503, 'SERVICE_UNAVAILABLE', { retryAfter: 30 }),
    });
    const { router } = await renderApp('/recherche?q=momo');
    const { user, dock } = await openDock();
    await send({ user, dock });
    expect(await dock.findByText(/Assistant indisponible/)).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(callsTo(fetchMock, 'POST /assistant/answers')).toHaveLength(1);

    await user.click(dock.getByRole('button', { name: 'Fermer l’assistant' }));
    await router.navigate({ to: '/parametres' });
    const again = await openDock('Ouvrir l’assistant');
    expect(await again.dock.findByText(/Assistant indisponible/)).toBeInTheDocument();
    expect(again.dock.queryByRole('textbox')).toBeNull();
    await again.user.click(again.dock.getByRole('button', { name: 'Fermer l’assistant' }));

    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 31_000);
    const later = await openDock('Ouvrir l’assistant');
    expect(await later.dock.findByRole('textbox', { name: 'Votre message' })).toBeInTheDocument();
  });

  it('invites a visitor to sign in and come back, and sends nothing', async () => {
    const fetchMock = mockApi({ 'GET /search': () => jsonResponse(SEARCH) });
    await renderApp('/recherche?q=momo');
    const { dock } = await openDock();
    expect(await dock.findByRole('link', { name: 'Se connecter' })).toHaveAttribute(
      'href',
      '/connexion?next=%2Frecherche%3Fq%3Dmomo',
    );
    expect(dock.queryByRole('textbox')).toBeNull();
    expect(callsTo(fetchMock, 'POST /assistant/answers')).toHaveLength(0);
  });

  it('closes with Escape and gives the focus back', async () => {
    member();
    await renderApp('/parametres');
    const { user } = await openDock('Ouvrir l’assistant');
    await screen.findByRole('textbox', { name: 'Votre message' });
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('complementary', { name: 'Assistant' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ouvrir l’assistant' })).toHaveFocus();
  });

  it('gives the title of the public page being read, unless the member removes it', async () => {
    const id = '7a1c2a34-0000-4000-8000-0000000000c9';
    const fetchMock = member({
      [`GET /learn/articles/${id}`]: () =>
        jsonResponse({
          id,
          title: 'Vérifier une signature',
          summary: '',
          type: 'tutorial',
          level: 'beginner',
          lang: 'fr',
          tags: [],
          related: [],
          author: { id, username: 'nadia', display_name: 'Nadia' },
          published_at: '2026-11-02T10:00:00Z',
          body_md: 'Texte\n\n```ts\nconst a = 1;\n```',
        }),
      'POST /assistant/answers': () => jsonResponse(answered),
    });
    await renderApp(`/apprendre/articles/${id}`);
    const { user, dock } = await openDock('Expliquer ce code');
    expect(await dock.findByText(/^Page lue.: Vérifier une signature$/)).toBeVisible();
    await send({ user, dock });
    await dock.findByText('Comment vérifier');
    await user.click(dock.getByRole('button', { name: 'Ne pas utiliser la page' }));
    await user.type(dock.getByRole('textbox', { name: 'Votre message' }), 'Merci bien{Enter}');
    await waitFor(() => {
      expect(callsTo(fetchMock, 'POST /assistant/answers')).toHaveLength(2);
    });
    const bodies = (await Promise.all(
      callsTo(fetchMock, 'POST /assistant/answers').map((request) => request.json()),
    )) as { question: string }[];
    expect(bodies[0]?.question).toBe(
      'Expliquer ce code\n\nconst a = 1;\n\nPage\u00A0: Vérifier une signature',
    );
    expect(bodies[1]?.question).toBe('Merci bien');
  });
});
