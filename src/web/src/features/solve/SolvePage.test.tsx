import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { callsTo, mockApi, problemResponse } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import { fillTags } from '../../test/tags';
import { member, page, question, questionId } from './testFixtures';
import { findVisibleText } from '../../test/visibleText';

const second = question({
  id: 'b0000000-0000-4000-8000-000000000002',
  title: 'Erreur CORS depuis une API Go',
  state: 'resolved',
  answer_count: 3,
  tags: ['go', 'cors'],
});

/** The error banner and its wrapper both expose role alert: look at all of them. */
async function expectAlert(text: string) {
  await waitFor(() => {
    const alerts = screen.getAllByRole('alert').map((alert) => alert.textContent);
    expect(alerts.join(' ')).toContain(text);
  });
}

function params(request: Request | undefined) {
  return new URL(request?.url ?? 'http://x').searchParams;
}

describe('SolvePage list', () => {
  it('opens on the problem to describe, then lists the questions, in French', async () => {
    setLanguages(['fr-FR']);
    member({ 'GET /questions': () => page([question(), second]) });
    await renderApp('/solve');

    expect(await screen.findByRole('heading', { level: 1, name: 'Résoudre' })).toBeInTheDocument();
    // A first-level page has nothing to lead back to.
    expect(screen.queryByRole('navigation', { name: 'Fil d’Ariane' })).toBeNull();
    const link = await screen.findByRole('link', { name: 'Webhook non reçu après un paiement' });
    expect(link).toHaveAttribute('href', `/questions/${questionId}`);
    const results = screen.getByRole('region', { name: 'Questions' });
    expect(within(results).getByText('Sans réponse')).toBeInTheDocument();
    expect(within(results).getByText('Résolue')).toBeInTheDocument();
    expect(within(results).getByText('Go')).toBeInTheDocument();
    expect(within(results).getAllByText('Kofi Mensah')).toHaveLength(2);

    await userEvent
      .setup({ delay: null })
      .click(screen.getByRole('button', { name: /^Décrire un problème/ }));
    expect(await screen.findByRole('complementary', { name: 'Djéli, l’agent' })).toBeVisible();
  });

  it('shows on a row the author, the problem in plain words, the answers and the subjects only', async () => {
    setLanguages(['fr-FR']);
    mockApi({
      'GET /questions': () =>
        page([
          question({
            vote_score: 14,
            answer_count: 2,
            state: 'answered',
            body_md:
              '## Contexte\n\nMon `webhook` **ne répond pas** depuis [hier](https://example.org).',
            author: {
              id: 'b0000000-0000-4000-8000-0000000000aa',
              username: 'kofi',
              display_name: 'Kofi Mensah',
              country: 'BF',
            },
          }),
        ]),
    });
    await renderApp('/solve');

    const link = await screen.findByRole('link', { name: 'Webhook non reçu après un paiement' });
    const row = link.closest('li') as HTMLElement;
    expect(within(row).getByText('2 réponses')).toBeVisible();
    expect(within(row).getByText('Kofi Mensah')).toBeVisible();
    // The excerpt is plain text: no Markdown marks, no link target.
    expect(within(row).getByText('Contexte Mon webhook ne répond pas depuis hier.')).toBeVisible();
    // The woven picture of the question, not the initials of the person, whose name is written.
    expect(row.querySelector('.thumb')).not.toBeNull();
    expect(within(row).queryByText('KM')).toBeNull();
    // No vote column, no raw code, no date.
    expect(row).not.toHaveTextContent(/Score|14|BF|FR|2026/);
    expect(link.closest('[lang]')).toHaveAttribute('lang', 'fr');
  });

  it('filters by subject, one at a time', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({ 'GET /questions': () => page([question()]) });
    const user = userEvent.setup({ delay: null });
    const { router } = await renderApp('/solve?sort=votes');
    const chips = within(await screen.findByRole('group', { name: 'Sujet' }));
    expect(chips.getByRole('button', { name: 'Tous' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(chips.getByRole('button', { name: 'Sécurité' }));
    await waitFor(() => {
      expect(params(callsTo(fetchMock, 'GET /questions').at(-1)).get('tag')).toBe('securite');
    });
    expect(router.state.location.search).toEqual({ sort: 'votes', tag: 'securite' });
    expect(chips.getByRole('button', { name: 'Sécurité' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(chips.getByRole('button', { name: 'Tous' }));
    await waitFor(() => {
      expect(params(callsTo(fetchMock, 'GET /questions').at(-1)).has('tag')).toBe(false);
    });
  });

  it('filters by state behind « Filtrer », sent to the server', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({ 'GET /questions': () => page([question()]) });
    const user = userEvent.setup({ delay: null });
    await renderApp('/solve');
    await screen.findByRole('link', { name: 'Webhook non reçu après un paiement' });
    expect(screen.queryByRole('combobox', { name: /^État/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Filtrer' }));
    const choose = async (name: string) => {
      await user.click(screen.getByRole('combobox', { name: /^État/ }));
      await user.click(await screen.findByRole('option', { name }));
    };
    await choose('Résolues');
    await waitFor(() => {
      expect(params(callsTo(fetchMock, 'GET /questions').at(-1)).get('state')).toBe('resolved');
    });
    await choose('Toutes');
    await waitFor(() => {
      expect(params(callsTo(fetchMock, 'GET /questions').at(-1)).has('state')).toBe(false);
    });
  });

  it('opens the form from the address, with a way back to the list', async () => {
    setLanguages(['fr-FR']);
    member({ 'GET /questions': () => page([question()]) });
    const user = userEvent.setup({ delay: null });
    await renderApp('/solve#ask');
    const title = await screen.findByRole('heading', { level: 1, name: 'Trouver une solution' });
    expect(title).toHaveFocus();
    expect(screen.queryByRole('region', { name: 'Questions' })).not.toBeInTheDocument();
    const trail = screen.getByRole('navigation', { name: 'Fil d’Ariane' });
    await user.click(within(trail).getByRole('link', { name: 'Résoudre' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Résoudre' })).toBeInTheDocument();
    expect(
      await screen.findByRole('link', { name: 'Webhook non reçu après un paiement' }),
    ).toBeVisible();
  });

  it('opens the ask view when the hash becomes #ask while already on the list', async () => {
    setLanguages(['fr-FR']);
    member({ 'GET /questions': () => page([question()]) });
    const { router } = await renderApp('/solve');
    await screen.findByRole('link', { name: 'Webhook non reçu après un paiement' });

    await act(() => router.navigate({ to: '/solve', hash: 'ask' }));

    const heading = await screen.findByRole('heading', { level: 1, name: 'Trouver une solution' });
    expect(heading).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: /Titre/ })).toHaveFocus();
    });
  });

  it('loads the next page with the opaque cursor', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({
      'GET /questions': (request) =>
        params(request).get('cursor') === 'cur-2' ? page([second]) : page([question()], 'cur-2'),
    });
    const user = userEvent.setup({ delay: null });
    await renderApp('/solve');
    await screen.findByRole('link', { name: 'Webhook non reçu après un paiement' });
    await user.click(screen.getByRole('button', { name: 'Afficher plus' }));

    expect(
      await screen.findByRole('link', { name: 'Erreur CORS depuis une API Go' }),
    ).toBeVisible();
    expect(callsTo(fetchMock, 'GET /questions')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Afficher plus' })).not.toBeInTheDocument();
  });

  it('sends the search text and the tag to the server, which ranks the results', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({ 'GET /questions': () => page([question()]) });
    const user = userEvent.setup({ delay: null });
    await renderApp('/solve');
    await screen.findByRole('link', { name: 'Webhook non reçu après un paiement' });

    // The other filters sit behind one quiet control.
    expect(screen.queryByRole('textbox', { name: 'Étiquette' })).not.toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: 'Filtrer' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await user.type(screen.getByRole('searchbox', { name: 'Rechercher une question' }), 'cors');
    await user.type(screen.getByRole('textbox', { name: 'Étiquette' }), 'go');
    await user.type(screen.getByRole('textbox', { name: 'Étiquette' }), '{Enter}');

    await waitFor(() => {
      const last = callsTo(fetchMock, 'GET /questions').at(-1);
      expect(params(last).get('q')).toBe('cors');
      expect(params(last).get('tag')).toBe('go');
    });
    // The panel stays open, with a reset that clears every filter.
    expect(await screen.findByRole('textbox', { name: 'Étiquette' })).toHaveValue('go');
    await user.click(screen.getByRole('button', { name: 'Effacer les filtres' }));
    await waitFor(() => {
      const last = callsTo(fetchMock, 'GET /questions').at(-1);
      expect(params(last).has('q')).toBe(false);
      expect(params(last).has('tag')).toBe(false);
    });
  });

  it('says so when nothing matches, and when the load fails', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /questions': () => page([]) });
    await renderApp('/solve?q=zzz');
    expect(await findVisibleText('Aucune question ne correspond')).toBeInTheDocument();
  });

  it('shows a retryable error when the list cannot be loaded', async () => {
    setLanguages(['fr-FR']);
    let calls = 0;
    mockApi({
      'GET /questions': () =>
        ++calls === 1 ? problemResponse(500, 'INTERNAL_ERROR') : page([question()]),
    });
    const user = userEvent.setup({ delay: null });
    await renderApp('/solve');
    await expectAlert('Une erreur est survenue');
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(
      await screen.findByRole('link', { name: 'Webhook non reçu après un paiement' }),
    ).toBeVisible();
  });
});

const linkedId = 'd0000000-0000-4000-8000-000000000009';

describe('SolvePage pre-filled link', () => {
  it('shows the link from the route as a removable chip and sends it', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = member({
      'GET /questions': () => page([]),
      'POST /questions': () => jsonResponse(question(), { status: 201 }),
    });
    const user = userEvent.setup({ delay: null });
    await renderApp(`/solve?link=article:${linkedId}`);
    // The form opens by itself: the visitor came from an article to ask about it.
    await user.type(await screen.findByRole('textbox', { name: 'Titre' }), 'Une question précise');
    await user.type(screen.getByRole('textbox', { name: 'Détail' }), 'Contexte.');
    await fillTags(screen.getByRole('combobox', { name: /Étiquettes/ }), 'go');
    expect(screen.getByText('Article')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /Identifiant/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Publier la question' }));

    await waitFor(() => {
      expect(callsTo(fetchMock, 'POST /questions')).toHaveLength(1);
    });
    const body = (await callsTo(fetchMock, 'POST /questions')[0]?.clone().json()) as Record<
      string,
      unknown
    >;
    expect(body.links).toEqual([{ type: 'article', id: linkedId }]);
  });

  it('drops the link when the chip is removed', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = member({
      'GET /questions': () => page([]),
      'POST /questions': () => jsonResponse(question(), { status: 201 }),
    });
    const user = userEvent.setup({ delay: null });
    await renderApp(`/solve?link=resource:${linkedId}`);
    await user.type(await screen.findByRole('textbox', { name: 'Titre' }), 'Une question de fiche');
    await user.type(screen.getByRole('textbox', { name: 'Détail' }), 'Contexte.');
    await fillTags(screen.getByRole('combobox', { name: /Étiquettes/ }), 'go');
    await user.click(screen.getByRole('button', { name: 'Retirer le lien Fiche' }));
    expect(screen.queryByText('Fiche')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Publier la question' }));
    await waitFor(() => {
      expect(callsTo(fetchMock, 'POST /questions')).toHaveLength(1);
    });
    const body = (await callsTo(fetchMock, 'POST /questions')[0]?.clone().json()) as Record<
      string,
      unknown
    >;
    expect(body.links).toBeUndefined();
  });

  it('ignores a malformed or unsupported link, and offers no free identifier field', async () => {
    setLanguages(['fr-FR']);
    member({ 'GET /questions': () => page([]) });
    await renderApp('/solve?link=question:not-a-uuid#ask');
    expect(await screen.findByRole('textbox', { name: 'Titre' })).toBeVisible();
    expect(screen.queryByRole('textbox', { name: /Identifiant/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ajouter le lien/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Retirer le lien/ })).not.toBeInTheDocument();
  });

  it('keeps the link through the sign-in invitation', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /questions': () => page([]) });
    await renderApp(`/solve?link=article:${linkedId}`);
    const invite = await screen.findByRole('link', {
      name: 'Se connecter pour publier',
    });
    expect(invite).toHaveAttribute(
      'href',
      `/connexion?next=${encodeURIComponent(`/solve?link=article:${linkedId}`)}`,
    );
  });
});

describe('SolvePage ask flow', () => {
  it('invites an anonymous visitor to sign in, coming back to the form', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /questions': () => page([]) });
    await renderApp('/solve#ask');
    const link = await screen.findByRole('link', { name: 'Se connecter pour publier' });
    expect(link).toHaveAttribute('href', '/connexion?next=%2Fsolve%23ask');
    expect(screen.queryByRole('textbox', { name: 'Titre' })).not.toBeInTheDocument();
  });

  async function fillAndOpen(user: ReturnType<typeof userEvent.setup>) {
    await screen.findByRole('textbox', { name: 'Titre' });
    await user.type(screen.getByRole('textbox', { name: 'Titre' }), 'Comment signer un webhook ?');
    await user.type(screen.getByRole('textbox', { name: 'Détail' }), 'Voici le contexte.');
    await fillTags(screen.getByRole('combobox', { name: /Étiquettes/ }), 'Go, webhook');
  }

  it('publishes with an Idempotency-Key and a JSON body, then opens the question', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = member({
      'GET /questions': () => page([]),
      'POST /questions': () => jsonResponse(question({ id: questionId }), { status: 201 }),
      'GET /questions/b0000000-0000-4000-8000-000000000001': () => jsonResponse(question()),
      'GET /questions/b0000000-0000-4000-8000-000000000001/answers': () => page([]),
    });
    const user = userEvent.setup({ delay: null });
    const { router } = await renderApp('/solve#ask');
    await fillAndOpen(user);
    await user.click(screen.getByRole('button', { name: 'Publier la question' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/questions/${questionId}`);
    });
    const post = callsTo(fetchMock, 'POST /questions')[0];
    expect(post?.headers.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/);
    expect(post?.headers.get('X-CSRF-Token')).toBe('csrf-member');
    expect(post?.headers.get('Content-Type')).toContain('application/json');
    expect(await post?.clone().json()).toEqual({
      title: 'Comment signer un webhook ?',
      body_md: 'Voici le contexte.',
      lang: 'fr',
      tags: ['go', 'webhook'],
    });
  });

  it('keeps the code in the text, with a single place to write it', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = member({
      'GET /questions': () => page([]),
      'POST /questions': () => jsonResponse(question(), { status: 201 }),
    });
    const user = userEvent.setup({ delay: null });
    await renderApp('/solve#ask');
    await fillAndOpen(user);
    expect(screen.queryByRole('textbox', { name: /Extrait de code/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('textbox', { name: 'Détail' }));
    await user.paste('\nfunc main() {\n\tprint(1)\n}\n');
    await user.click(screen.getByRole('button', { name: 'Publier la question' }));
    await waitFor(() => {
      expect(callsTo(fetchMock, 'POST /questions')).toHaveLength(1);
    });
    const body = (await callsTo(fetchMock, 'POST /questions')[0]?.clone().json()) as Record<
      string,
      unknown
    >;
    expect(body.body_md).toBe('Voici le contexte.\n```go\nfunc main() {\n\tprint(1)\n}\n```');
    expect(body).not.toHaveProperty('snippets');
    expect(body).not.toHaveProperty('links');
  });

  it('proposes the tags the text names, and adds the one picked', async () => {
    setLanguages(['fr-FR']);
    member({ 'GET /questions': () => page([]) });
    const user = userEvent.setup({ delay: null });
    await renderApp('/solve?title=Ma%20signature%20HMAC%20de%20webhook');
    expect(await screen.findByRole('textbox', { name: 'Titre' })).toHaveValue(
      'Ma signature HMAC de webhook',
    );
    const proposed = screen.getByRole('list', { name: 'Étiquettes proposées' });
    await user.click(within(proposed).getByRole('button', { name: 'Ajouter Webhooks' }));
    expect(within(proposed).queryByRole('button', { name: 'Ajouter Webhooks' })).toBeNull();
    expect(within(proposed).getByRole('button', { name: 'Ajouter Sécurité' })).toBeVisible();
    expect(screen.getByText('Webhooks')).toBeVisible();
  });

  it('shows close content while the title is written, and says what will come otherwise', async () => {
    setLanguages(['fr-FR']);
    const hit = { type: 'question', id: questionId, title: 'Signature refusée', snippet: '' };
    const fetchMock = member({
      'GET /questions': () => page([]),
      'GET /search': () =>
        jsonResponse({ query: 'q', groups: { questions: { items: [hit], has_more: false } } }),
    });
    const view = await renderApp('/solve?title=Signature%20du%20webhook');
    const near = within(await screen.findByRole('region', { name: 'Déjà sur Open Stack' }));
    expect(await near.findByRole('link', { name: 'Signature refusée' })).toHaveAttribute(
      'href',
      `/questions/${questionId}`,
    );
    expect(new URL(callsTo(fetchMock, 'GET /search')[0]?.url ?? '').searchParams.get('q')).toBe(
      'signature or webhook',
    );
    view.unmount();

    member({
      'GET /questions': () => page([]),
      'GET /search': () => problemResponse(500, 'INTERNAL_ERROR'),
    });
    await renderApp('/solve?title=Signature%20du%20webhook');
    await screen.findByRole('textbox', { name: 'Titre' });
    const empty = within(screen.getByRole('region', { name: 'Déjà sur Open Stack' }));
    expect(
      empty.getByText('Les réponses proches apparaissent pendant que vous écrivez.'),
    ).toBeVisible();
    expect(empty.queryByRole('link')).toBeNull();
  });

  it('keeps the same Idempotency-Key on a retry, and renews it once the content changes', async () => {
    setLanguages(['fr-FR']);
    let attempts = 0;
    const fetchMock = member({
      'GET /questions': () => page([]),
      'POST /questions': () =>
        ++attempts < 3
          ? problemResponse(503, 'SERVICE_UNAVAILABLE')
          : jsonResponse(question(), { status: 201 }),
    });
    const user = userEvent.setup({ delay: null });
    await renderApp('/solve#ask');
    await fillAndOpen(user);
    const submit = screen.getByRole('button', { name: 'Publier la question' });
    await user.click(submit);
    await screen.findAllByRole('alert');
    await user.click(submit);
    await waitFor(() => {
      expect(callsTo(fetchMock, 'POST /questions')).toHaveLength(2);
    });
    await user.type(screen.getByRole('textbox', { name: 'Détail' }), ' Précision.');
    await user.click(submit);
    await waitFor(() => {
      expect(callsTo(fetchMock, 'POST /questions')).toHaveLength(3);
    });
    const keys = callsTo(fetchMock, 'POST /questions').map((r) => r.headers.get('Idempotency-Key'));
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it('puts server violations on the matching fields', async () => {
    setLanguages(['fr-FR']);
    member({
      'GET /questions': () => page([]),
      'POST /questions': () =>
        problemResponse(422, 'VALIDATION_ERROR', {
          violations: [
            { field: '/title', code: 'too_short' },
            { field: '/tags', code: 'too_many_items' },
          ],
        }),
    });
    const user = userEvent.setup({ delay: null });
    await renderApp('/solve#ask');
    await fillAndOpen(user);
    await user.click(screen.getByRole('button', { name: 'Publier la question' }));

    expect(await screen.findByText('Le titre doit faire entre 5 et 200 caractères.')).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Titre' })).toBeInvalid();
    expect(screen.getByRole('combobox', { name: /Étiquettes/ })).toBeInvalid();
    expect(screen.getByRole('textbox', { name: 'Détail' })).toBeValid();
  });

  it('keeps the first five tags of a longer list', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = member({
      'GET /questions': () => page([]),
      'POST /questions': () => jsonResponse(question(), { status: 201 }),
    });
    const user = userEvent.setup({ delay: null });
    await renderApp('/solve#ask');
    await screen.findByRole('textbox', { name: 'Titre' });
    await user.type(screen.getByRole('textbox', { name: 'Titre' }), 'Un titre valable');
    await user.type(screen.getByRole('textbox', { name: 'Détail' }), 'Contexte.');
    await fillTags(screen.getByRole('combobox', { name: /Étiquettes/ }), 'a, b, c, d, e, f');
    await user.click(screen.getByRole('button', { name: 'Publier la question' }));

    await waitFor(() => {
      expect(callsTo(fetchMock, 'POST /questions')).toHaveLength(1);
    });
    const body = (await callsTo(fetchMock, 'POST /questions')[0]?.clone().json()) as {
      tags: string[];
    };
    expect(body.tags).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('asks for at least one tag before calling the server', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = member({ 'GET /questions': () => page([]) });
    const user = userEvent.setup({ delay: null });
    await renderApp('/solve#ask');
    await screen.findByRole('textbox', { name: 'Titre' });
    await user.type(screen.getByRole('textbox', { name: 'Titre' }), 'Un titre valable');
    await user.type(screen.getByRole('textbox', { name: 'Détail' }), 'Contexte.');
    await user.click(screen.getByRole('button', { name: 'Publier la question' }));

    expect(await screen.findByText(/De 1 à 5 étiquettes/)).toBeVisible();
    expect(callsTo(fetchMock, 'POST /questions')).toHaveLength(0);
  });

  it('shows the server message when the email is not verified', async () => {
    setLanguages(['fr-FR']);
    member({
      'GET /questions': () => page([]),
      'POST /questions': () => problemResponse(403, 'EMAIL_NOT_VERIFIED'),
    });
    const user = userEvent.setup({ delay: null });
    await renderApp('/solve#ask');
    await fillAndOpen(user);
    await user.click(screen.getByRole('button', { name: 'Publier la question' }));
    await expectAlert('Confirmez d’abord votre adresse e-mail.');
  });

  it('is written in English when the browser asks for it', async () => {
    setLanguages(['en-GB']);
    member({ 'GET /questions': () => page([]) });
    await renderApp('/solve#ask');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Find a solution' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publish the question' })).toBeInTheDocument();
  });
});

describe('SolvePage and the assistant', () => {
  it('hands the draft to the assistant, without sending or publishing anything', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = member({ 'GET /questions': () => page([]) });
    const user = userEvent.setup({ delay: null });
    await renderApp('/solve#ask');
    await screen.findByRole('textbox', { name: 'Titre' });
    await user.type(screen.getByRole('textbox', { name: 'Titre' }), 'Signature refusée');
    await user.type(screen.getByRole('textbox', { name: 'Détail' }), 'Le HMAC change.');
    await user.click(screen.getByRole('button', { name: /^Demander à Djéli(?!,)/ }));
    const dock = within(await screen.findByRole('complementary', { name: 'Djéli, l’agent' }));
    expect(await dock.findByRole('textbox', { name: 'Votre message' })).toHaveValue(
      'Signature refusée\n\nLe HMAC change.',
    );
    expect(callsTo(fetchMock, 'POST /assistant/answers')).toHaveLength(0);
    expect(callsTo(fetchMock, 'POST /questions')).toHaveLength(0);
  });

  it('posts the question independently of the assistant, which is never asked', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = member({
      'GET /questions': () => page([]),
      'POST /questions': () => jsonResponse(question({ id: questionId }), { status: 201 }),
      'GET /questions/b0000000-0000-4000-8000-000000000001': () => jsonResponse(question()),
      'GET /questions/b0000000-0000-4000-8000-000000000001/answers': () => page([]),
    });
    const user = userEvent.setup({ delay: null });
    const { router } = await renderApp('/solve#ask');
    await screen.findByRole('textbox', { name: 'Titre' });
    await user.type(screen.getByRole('textbox', { name: 'Titre' }), 'Comment signer un webhook ?');
    await user.type(screen.getByRole('textbox', { name: 'Détail' }), 'Contexte.');
    await fillTags(screen.getByRole('combobox', { name: /Étiquettes/ }), 'go');
    await user.click(screen.getByRole('button', { name: 'Publier la question' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/questions/${questionId}`);
    });
    expect(callsTo(fetchMock, 'POST /assistant/answers')).toHaveLength(0);
  });
});
