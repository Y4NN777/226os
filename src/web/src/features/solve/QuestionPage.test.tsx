import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { anonymousSession, callsTo, memberSession, mockApi, problemResponse } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import { fillTags } from '../../test/tags';
import { answer, member, memberId, page, question, questionId, withEtag } from './testFixtures';
import { findVisibleText, queryVisibleAlerts } from '../../test/visibleText';

const base = `/questions/${questionId}`;
const key = (suffix = '') => `${base}${suffix}`;
const accepted = answer({
  id: 'c0000000-0000-4000-8000-000000000002',
  body_md: 'La réponse retenue.',
  is_accepted: true,
  author: {
    id: 'b0000000-0000-4000-8000-0000000000bb',
    username: 'ibrahim',
    display_name: 'Ibrahim Traoré',
  },
});
const plain = answer({ body_md: 'Une autre piste.' });

async function expectAlert(text: string) {
  await waitFor(() => {
    const alerts = screen.getAllByRole('alert').map((alert) => alert.textContent);
    expect(alerts.join(' ')).toContain(text);
  });
}

function readRoutes(overrides: Record<string, () => Response> = {}) {
  return {
    [`GET ${key()}`]: () => withEtag(question(), '"v1"'),
    [`GET ${key('/answers')}`]: () => page([plain, accepted]),
    ...overrides,
  };
}

describe('QuestionPage reading', () => {
  it('names the subjects of a question in words', async () => {
    setLanguages(['fr-FR']);
    const tagged = question({ tags: ['securite'] });
    mockApi(readRoutes({ [`GET ${key()}`]: () => withEtag(tagged, '"v1"') }));
    await renderApp(base);
    expect(await screen.findByText('Sécurité')).toBeInTheDocument();
    expect(screen.queryByText('securite')).toBeNull();
  });

  it('asks for 50 answers a page, so a question with up to 50 answers has a single page', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi(readRoutes());
    await renderApp(base);
    await screen.findByRole('list', { name: 'Réponses' });
    const call = callsTo(fetchMock, `GET ${key('/answers')}`)[0];
    expect(new URL(call?.url ?? '').searchParams.get('limit')).toBe('50');
  });

  it('never shows an answer twice when a vote moved it into the next page', async () => {
    setLanguages(['fr-FR']);
    const third = answer({ id: 'c0000000-0000-4000-8000-000000000003', body_md: 'Une troisième.' });
    mockApi({
      ...readRoutes(),
      [`GET ${key('/answers')}`]: (request: Request) =>
        new URL(request.url).searchParams.get('cursor') === 'p2'
          ? page([plain, third])
          : page([accepted, plain], 'p2'),
    });
    await renderApp(base);
    const list = await screen.findByRole('list', { name: 'Réponses' });
    await userEvent
      .setup({ delay: null })
      .click(screen.getByRole('button', { name: 'Afficher plus' }));
    await within(list).findByText('Une troisième.');
    expect(within(list).getAllByText('Une autre piste.')).toHaveLength(1);
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
  });

  it('shows the question, its tags and snippet, and the answers with the accepted one first', async () => {
    setLanguages(['fr-FR']);
    mockApi(
      readRoutes({
        [`GET ${key()}`]: () =>
          withEtag(
            question({
              state: 'resolved',
              snippets: [{ language: 'go', code: 'http.ListenAndServe(":80", nil)' }],
              related: [
                { type: 'resource', id: 'd0000000-0000-4000-8000-000000000001', title: 'Wave Pay' },
                { type: 'project', id: 'd0000000-0000-4000-8000-000000000002', title: 'Kora SDK' },
              ],
            }),
            '"v1"',
          ),
      }),
    );
    await renderApp(base);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Webhook non reçu après un paiement' }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Kofi Mensah').length).toBeGreaterThan(0);
    expect(screen.getByText('webhook')).toBeInTheDocument();
    // The code block splits the code into highlighted spans: read the text as a whole.
    expect(document.body.textContent).toContain('http.ListenAndServe(":80", nil)');
    expect(screen.getByRole('link', { name: 'Wave Pay' })).toHaveAttribute(
      'href',
      '/discover/d0000000-0000-4000-8000-000000000001',
    );
    expect(screen.getByRole('link', { name: 'Kora SDK' })).toHaveAttribute(
      'href',
      '/build/d0000000-0000-4000-8000-000000000002',
    );

    const list = await screen.findByRole('list', { name: 'Réponses' });
    const items = within(list).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('La réponse retenue.');
    expect(items[0]).toHaveTextContent('Solution retenue');
    expect(items[1]).toHaveTextContent('Une autre piste.');
    expect(items[1]).not.toHaveTextContent('Solution retenue');
  });

  it('lays out the title, one card of pages to see, and the answer', async () => {
    setLanguages(['fr-FR']);
    mockApi(
      readRoutes({
        [`GET ${key()}`]: () =>
          withEtag(
            question({
              state: 'resolved',
              answer_count: 2,
              vote_score: 14,
              country: 'SN',
              author: {
                id: 'b0000000-0000-4000-8000-0000000000aa',
                username: 'kofi',
                display_name: 'Kofi Mensah',
                country: 'BF',
              },
              related: [
                { type: 'resource', id: 'd0000000-0000-4000-8000-000000000001', title: 'Wave Pay' },
                {
                  type: 'question',
                  id: 'd0000000-0000-4000-8000-000000000003',
                  title: 'Une question voisine',
                },
              ],
            }),
            '"v1"',
          ),
        [`GET ${key('/answers')}`]: () =>
          page([
            answer({
              id: 'c0000000-0000-4000-8000-000000000005',
              body_md: 'Signez le corps brut.',
              lang: 'en',
              is_accepted: true,
              sources: ['https://example.org/docs/webhooks', 'javascript:alert(1)'],
              created_at: '2026-11-11T08:00:00Z',
            }),
          ]),
      }),
    );
    await renderApp(base);

    const title = await screen.findByRole('heading', {
      level: 1,
      name: 'Webhook non reçu après un paiement',
    });
    expect(title.closest('[lang]')).toHaveAttribute('lang', 'fr');
    // The title is right below: the trail only leads back.
    const trail = screen.getByRole('navigation', { name: 'Fil d’Ariane' });
    expect(within(trail).getAllByRole('link')).toHaveLength(1);
    expect(within(trail).getByRole('link', { name: 'Résoudre' })).toHaveAttribute('href', '/solve');
    const header = title.closest('header') as HTMLElement;
    expect(within(header).getByText('Résolue')).toBeInTheDocument();
    expect(within(header).getByRole('link', { name: 'Kofi Mensah' })).toHaveAttribute(
      'href',
      '/profils/kofi',
    );
    expect(within(header).getByText('10 nov. 2026').closest('time')).toHaveAttribute(
      'datetime',
      '2026-11-10T09:00:00Z',
    );
    // No raw code of a country or a language, and no block for them.
    expect(within(header).queryByText(/^(BF|FR)$/)).toBeNull();
    expect(screen.queryByText('Sénégal')).toBeNull();
    expect(screen.getAllByText(/^Score\s:\s14$/).length).toBeGreaterThan(0);

    const also = screen.getByRole('region', { name: 'À voir aussi' });
    expect(within(also).getByText('Fiche')).toBeInTheDocument();
    expect(within(also).getByText('Question')).toBeInTheDocument();
    expect(within(also).getByRole('link', { name: 'Une question voisine' })).toHaveAttribute(
      'href',
      '/questions/d0000000-0000-4000-8000-000000000003',
    );

    const list = await screen.findByRole('list', { name: 'Réponses' });
    expect(screen.getByRole('heading', { level: 2, name: '2 réponses' })).toBeInTheDocument();
    const item = within(list).getAllByRole('listitem')[0] as HTMLElement;
    expect(within(item).getByText('Solution retenue')).toBeInTheDocument();
    expect(within(item).getByText('Sources')).toBeInTheDocument();
    expect(
      within(item).getByRole('link', { name: /example\.org\/docs\/webhooks/ }),
    ).toHaveAttribute('href', 'https://example.org/docs/webhooks');
    // A source that is not an http(s) URL is shown as text, never as a link.
    expect(within(item).queryByRole('link', { name: /javascript/ })).not.toBeInTheDocument();
    expect(within(item).getByText('Fatou Diallo')).toBeInTheDocument();
    expect(within(item).getByText('11 nov. 2026')).toBeInTheDocument();
    expect(within(item).queryByText('EN')).toBeNull();
    expect(within(item).getByText('Signez le corps brut.').closest('[lang]')).toHaveAttribute(
      'lang',
      'en',
    );
  });

  it('never turns raw HTML in a body into elements', async () => {
    setLanguages(['fr-FR']);
    mockApi(
      readRoutes({
        [`GET ${key()}`]: () =>
          withEtag(
            question({
              body_md: 'Avant <img src=x onerror="alert(1)"> <script>alert(2)</script> après',
            }),
            '"v1"',
          ),
      }),
    );
    await renderApp(base);
    await screen.findByRole('heading', { level: 1 });
    await screen.findByRole('list', { name: 'Réponses' });
    // The page content, not the shell: the top bar's logo is a legitimate image.
    expect(screen.getByRole('main').querySelector('img, script, [onerror]')).toBeNull();
  });

  it('shows a not-found state for an unknown question', async () => {
    setLanguages(['fr-FR']);
    mockApi({ [`GET ${key()}`]: () => problemResponse(404, 'NOT_FOUND') });
    await renderApp(base);
    expect(await findVisibleText('Question introuvable')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retour aux questions' })).toHaveAttribute(
      'href',
      '/solve',
    );
  });

  it('says when nobody has answered yet', async () => {
    setLanguages(['fr-FR']);
    mockApi(readRoutes({ [`GET ${key('/answers')}`]: () => page([]) }));
    await renderApp(base);
    expect(await findVisibleText('En attente d’une réponse')).toBeInTheDocument();
  });

  it('adds close content to the linked pages, and leads to the next question', async () => {
    setLanguages(['fr-FR']);
    const other = question({ id: 'b0000000-0000-4000-8000-0000000000c9', title: 'La suivante' });
    const none = { items: [], total: 0 };
    mockApi(
      readRoutes({
        'GET /questions': () => page([question(), other]),
        'GET /search': () =>
          jsonResponse({
            groups: {
              resources: none,
              projects: none,
              questions: {
                items: [question(), other].map(({ id, title, lang }) => ({ id, title, lang })),
                total: 2,
              },
              learn: {
                items: [
                  {
                    id: 'd0000000-0000-4000-8000-000000000009',
                    title: 'Vérifier une signature',
                    lang: 'fr',
                  },
                ],
                total: 1,
              },
            },
          }),
      }),
    );
    await renderApp(base);
    expect(
      await screen.findByRole('link', { name: 'Question suivante La suivante' }),
    ).toHaveAttribute('href', '/questions/b0000000-0000-4000-8000-0000000000c9');
    const also = await screen.findByRole('region', { name: 'À voir aussi' });
    // Neither the question itself nor the next one, which has its own card.
    expect(
      within(also)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Vérifier une signature']);
  });

  it('takes the answer to Djéli, with the question, to adapt it', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = member(readRoutes());
    const user = userEvent.setup({ delay: null });
    await renderApp(base);
    const [adapt] = await screen.findAllByRole('button', { name: 'Adapter à mon cas' });
    await user.click(adapt as HTMLElement);
    const panel = await screen.findByRole('complementary', { name: /Djéli/ });
    await waitFor(() => {
      expect(within(panel).getByRole<HTMLTextAreaElement>('textbox').value).toContain(
        'Webhook non reçu après un paiement',
      );
    });
    // Filled in, never sent by the page.
    expect(callsTo(fetchMock, 'POST /assistant/answers')).toHaveLength(0);
  });

  it('is written in English when the browser asks for it', async () => {
    setLanguages(['en-GB']);
    mockApi(readRoutes());
    await renderApp(base);
    expect(await screen.findByRole('list', { name: 'Answers' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in to answer' })).toBeInTheDocument();
  });
});

describe('QuestionPage answering', () => {
  it('invites an anonymous visitor to sign in, coming back to this question', async () => {
    setLanguages(['fr-FR']);
    mockApi(readRoutes());
    await renderApp(base);
    const link = await screen.findByRole('link', { name: 'Se connecter pour répondre' });
    expect(link).toHaveAttribute('href', `/connexion?next=${encodeURIComponent(base)}`);
    expect(screen.queryByRole('textbox', { name: 'Votre réponse' })).not.toBeInTheDocument();
  });

  it('posts an answer with an Idempotency-Key and shows it after the refresh', async () => {
    setLanguages(['fr-FR']);
    let posted = false;
    const fetchMock = member(
      readRoutes({
        [`GET ${key('/answers')}`]: () =>
          page(
            posted
              ? [
                  plain,
                  answer({
                    id: 'c0000000-0000-4000-8000-000000000009',
                    body_md: 'Ma contribution.',
                  }),
                ]
              : [plain],
          ),
        [`POST ${key('/answers')}`]: () => {
          posted = true;
          return jsonResponse(answer({ body_md: 'Ma contribution.' }), { status: 201 });
        },
      }),
    );
    const user = userEvent.setup({ delay: null });
    await renderApp(base);
    await user.type(
      await screen.findByRole('textbox', { name: 'Votre réponse' }),
      'Ma contribution.',
    );
    await user.click(screen.getByRole('button', { name: 'Publier la réponse' }));

    expect(await screen.findByText('Ma contribution.')).toBeInTheDocument();
    const post = callsTo(fetchMock, `POST ${key('/answers')}`)[0];
    expect(post?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(post?.headers.get('X-CSRF-Token')).toBe('csrf-member');
    expect(await post?.clone().json()).toEqual({ body_md: 'Ma contribution.', lang: 'fr' });
    expect(screen.getByRole('textbox', { name: 'Votre réponse' })).toHaveValue('');
  });

  it('shows the 403 EMAIL_NOT_VERIFIED message and keeps the text', async () => {
    setLanguages(['fr-FR']);
    member(
      readRoutes({ [`POST ${key('/answers')}`]: () => problemResponse(403, 'EMAIL_NOT_VERIFIED') }),
    );
    const user = userEvent.setup({ delay: null });
    await renderApp(base);
    await user.type(await screen.findByRole('textbox', { name: 'Votre réponse' }), 'Brouillon');
    await user.click(screen.getByRole('button', { name: 'Publier la réponse' }));
    await expectAlert('Confirmez d’abord votre adresse e-mail.');
    expect(screen.getByRole('textbox', { name: 'Votre réponse' })).toHaveValue('Brouillon');
  });

  it('puts a 422 violation on the answer field', async () => {
    setLanguages(['fr-FR']);
    member(
      readRoutes({
        [`POST ${key('/answers')}`]: () =>
          problemResponse(422, 'VALIDATION_ERROR', {
            violations: [{ field: '/body_md', code: 'too_long' }],
          }),
      }),
    );
    const user = userEvent.setup({ delay: null });
    await renderApp(base);
    await user.type(await screen.findByRole('textbox', { name: 'Votre réponse' }), 'Trop');
    await user.click(screen.getByRole('button', { name: 'Publier la réponse' }));
    expect(await screen.findByText(/20 000 caractères maximum/)).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Votre réponse' })).toBeInvalid();
  });
});

describe('QuestionPage editing', () => {
  const owned = () =>
    withEtag(
      question({ author: { id: memberId, username: 'awa', display_name: 'Awa Traoré' } }),
      '"v1"',
    );

  it('offers the edit to the author only', async () => {
    setLanguages(['fr-FR']);
    member(readRoutes());
    await renderApp(base);
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('button', { name: 'Modifier la question' })).not.toBeInTheDocument();
  });

  it('patches only what changed with the ETag in If-Match, then shows the new text', async () => {
    setLanguages(['fr-FR']);
    let title = 'Webhook non reçu après un paiement';
    const fetchMock = member(
      readRoutes({
        [`GET ${key()}`]: () =>
          withEtag(
            question({
              title,
              author: { id: memberId, username: 'awa', display_name: 'Awa Traoré' },
            }),
            '"v1"',
          ),
        [`PATCH ${key()}`]: () => {
          title = 'Webhook toujours non reçu';
          return withEtag(
            question({
              title,
              author: { id: memberId, username: 'awa', display_name: 'Awa Traoré' },
            }),
            '"v2"',
          );
        },
      }),
    );
    const user = userEvent.setup({ delay: null });
    await renderApp(base);
    await user.click(await screen.findByRole('button', { name: 'Modifier la question' }));
    const field = screen.getByRole('textbox', { name: 'Titre' });
    await user.clear(field);
    await user.type(field, 'Webhook toujours non reçu');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Webhook toujours non reçu' }),
    ).toBeInTheDocument();
    const patch = callsTo(fetchMock, `PATCH ${key()}`)[0];
    expect(patch?.headers.get('If-Match')).toBe('"v1"');
    expect(patch?.headers.get('X-CSRF-Token')).toBe('csrf-member');
    expect(await patch?.clone().json()).toEqual({ title: 'Webhook toujours non reçu' });
  });

  it('edits with the signed-in caller’s ETag after loading the question anonymously', async () => {
    setLanguages(['fr-FR']);
    let signedIn = false;
    const mine = { id: memberId, username: 'awa', display_name: 'Awa Traoré' };
    const fetchMock = mockApi({
      'GET /auth/session': () => jsonResponse(signedIn ? memberSession : anonymousSession),
      'POST /auth/sign-in': () => {
        signedIn = true;
        return jsonResponse(memberSession);
      },
      [`GET ${key()}`]: () =>
        withEtag(question({ author: mine }), signedIn ? '"member-v1"' : '"anon-v1"'),
      [`GET ${key('/answers')}`]: () => page([]),
      [`PATCH ${key()}`]: (request) =>
        request.headers.get('If-Match') === '"member-v1"'
          ? withEtag(question({ author: mine, title: 'Webhook toujours non reçu' }), '"member-v2"')
          : problemResponse(412, 'PRECONDITION_FAILED'),
    });
    const user = userEvent.setup({ delay: null });
    const { router } = await renderApp(base);
    await screen.findByRole('heading', { level: 1, name: 'Webhook non reçu après un paiement' });

    await router.navigate({ to: '/connexion', search: { next: base } });
    await user.type(await screen.findByLabelText('Adresse e-mail'), 'awa@example.org');
    await user.type(screen.getByLabelText('Mot de passe'), 'a long passphrase');
    await user.click(screen.getByRole('button', { name: 'Se connecter' }));

    await user.click(await screen.findByRole('button', { name: 'Modifier la question' }));
    const field = screen.getByRole('textbox', { name: 'Titre' });
    await user.clear(field);
    await user.type(field, 'Webhook toujours non reçu');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Webhook toujours non reçu' }),
    ).toBeInTheDocument();
    const patches = callsTo(fetchMock, `PATCH ${key()}`);
    expect(patches).toHaveLength(1);
    expect(patches[0]?.headers.get('If-Match')).toBe('"member-v1"');
  });

  it('shows a tag a moderator has hidden on the tags field, in plain French', async () => {
    setLanguages(['fr-FR']);
    const mine = { id: memberId, username: 'awa', display_name: 'Awa Traoré' };
    member(
      readRoutes({
        [`GET ${key()}`]: () => withEtag(question({ author: mine }), '"v1"'),
        [`PATCH ${key()}`]: () =>
          problemResponse(422, 'VALIDATION_ERROR', {
            violations: [{ field: '/tags', code: 'invalid_value' }],
          }),
      }),
    );
    const user = userEvent.setup({ delay: null });
    await renderApp(base);
    await user.click(await screen.findByRole('button', { name: 'Modifier la question' }));
    const tags = screen.getByRole('combobox', { name: /Étiquettes/ });
    await fillTags(tags, 'ancienne');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(
      await screen.findByText('Une étiquette n’est plus disponible. Retirez-la.'),
    ).toBeVisible();
    expect(screen.getByRole('combobox', { name: /Étiquettes/ })).toBeInvalid();
  });

  it('offers a reload on 412 and resends the edit with the fresh ETag', async () => {
    setLanguages(['fr-FR']);
    let etag = '"v1"';
    const fetchMock = member(
      readRoutes({
        [`GET ${key()}`]: () =>
          withEtag(
            question({ author: { id: memberId, username: 'awa', display_name: 'Awa Traoré' } }),
            etag,
          ),
        [`PATCH ${key()}`]: (() => {
          let attempts = 0;
          return () => {
            attempts += 1;
            if (attempts === 1) {
              etag = '"v2"';
              return problemResponse(412, 'PRECONDITION_FAILED');
            }
            return withEtag(question({ title: 'Titre corrigé' }), '"v3"');
          };
        })(),
      }),
    );
    const user = userEvent.setup({ delay: null });
    await renderApp(base);
    await user.click(await screen.findByRole('button', { name: 'Modifier la question' }));
    const field = screen.getByRole('textbox', { name: 'Titre' });
    await user.clear(field);
    await user.type(field, 'Titre corrigé');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(await findVisibleText('Question modifiée entre-temps')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Recharger' }));
    await waitFor(() => {
      expect(callsTo(fetchMock, `GET ${key()}`)).toHaveLength(2);
    });
    // The edit in progress survives the reload.
    expect(screen.getByRole('textbox', { name: 'Titre' })).toHaveValue('Titre corrigé');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => {
      expect(callsTo(fetchMock, `PATCH ${key()}`)).toHaveLength(2);
    });
    expect(callsTo(fetchMock, `PATCH ${key()}`)[1]?.headers.get('If-Match')).toBe('"v2"');
    expect(owned).toBeDefined();
  });

  it('keeps Save disabled until something changes, so an empty edit never closes silently', async () => {
    setLanguages(['fr-FR']);
    member(
      readRoutes({
        [`GET ${key()}`]: () =>
          withEtag(
            question({ author: { id: memberId, username: 'awa', display_name: 'Awa Traoré' } }),
            '"v1"',
          ),
      }),
    );
    const user = userEvent.setup({ delay: null });
    await renderApp(base);
    await user.click(await screen.findByRole('button', { name: 'Modifier la question' }));
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await user.type(screen.getByRole('textbox', { name: 'Titre' }), ' !');
    expect(screen.getByRole('button', { name: 'Enregistrer' })).not.toHaveAttribute(
      'aria-disabled',
    );
  });

  it('offers the reload prompt, and sends nothing, when a reload came back without an ETag', async () => {
    setLanguages(['fr-FR']);
    const author = { id: memberId, username: 'awa', display_name: 'Awa Traoré' };
    let reads = 0;
    const fetchMock = member(
      readRoutes({
        [`GET ${key()}`]: () => {
          reads += 1;
          return reads === 1
            ? withEtag(question({ author }), '"v1"')
            : jsonResponse(question({ author }));
        },
        [`PATCH ${key()}`]: () => problemResponse(412, 'PRECONDITION_FAILED'),
      }),
    );
    const user = userEvent.setup({ delay: null });
    await renderApp(base);
    await user.click(await screen.findByRole('button', { name: 'Modifier la question' }));
    await user.type(screen.getByRole('textbox', { name: 'Titre' }), ' !');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await user.click(await screen.findByRole('button', { name: 'Recharger' }));
    await waitFor(() => {
      expect(reads).toBe(2);
    });
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await findVisibleText('Question modifiée entre-temps')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Titre' })).toBeInTheDocument();
    expect(callsTo(fetchMock, `PATCH ${key()}`)).toHaveLength(1);
  });
});

describe('QuestionPage votes and acceptance', () => {
  const owner = { id: memberId, username: 'awa', display_name: 'Awa Traoré' };
  const ownedRoutes = (extra: Record<string, () => Response> = {}) =>
    readRoutes({ [`GET ${key()}`]: () => withEtag(question({ author: owner }), '"v1"'), ...extra });

  it('sends no probe: controls are shown to a member without any vote call', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = member(readRoutes());
    await renderApp(base);
    expect(
      (await screen.findAllByRole('button', { name: 'Voter pour la réponse' })).length,
    ).toBeGreaterThan(0);
    expect(callsTo(fetchMock, 'DELETE /votes')).toHaveLength(0);
    expect(callsTo(fetchMock, 'POST /votes')).toHaveLength(0);
  });

  it('hides vote and accept controls after a 501, with no error shown', async () => {
    setLanguages(['fr-FR']);
    member(ownedRoutes({ 'POST /votes': () => new Response(null, { status: 501 }) }));
    const user = userEvent.setup({ delay: null });
    await renderApp(base);
    const up = await screen.findAllByRole('button', { name: 'Voter pour la réponse' });
    expect(
      screen.getAllByRole('button', { name: 'Ça a résolu mon problème' }).length,
    ).toBeGreaterThan(0);
    await user.click(up[0] as HTMLElement);

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Voter pour/ })).not.toBeInTheDocument();
    });
    expect(
      screen.queryByRole('button', { name: /Ça a résolu mon problème/ }),
    ).not.toBeInTheDocument();
    // Empty live regions may exist; what matters is that no message is shown.
    expect(
      queryVisibleAlerts()
        .map((alert) => alert.textContent.trim())
        .filter(Boolean),
    ).toEqual([]);
    expect(screen.getAllByText(/Score :/).length).toBeGreaterThan(0);
  });

  it('hides the controls when accepting answers 501', async () => {
    setLanguages(['fr-FR']);
    member(ownedRoutes({ [`POST ${key('/accept')}`]: () => new Response(null, { status: 501 }) }));
    const user = userEvent.setup({ delay: null });
    await renderApp(base);
    const buttons = await screen.findAllByRole('button', { name: 'Ça a résolu mon problème' });
    await user.click(buttons[0] as HTMLElement);
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Voter pour/ })).not.toBeInTheDocument();
    });
    expect(
      screen.queryByRole('button', { name: /Ça a résolu mon problème/ }),
    ).not.toBeInTheDocument();
    // Empty live regions may exist; what matters is that no message is shown.
    expect(
      queryVisibleAlerts()
        .map((alert) => alert.textContent.trim())
        .filter(Boolean),
    ).toEqual([]);
  });

  it('casts a vote and shows the score the server returned', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = member(
      readRoutes({
        'POST /votes': () =>
          jsonResponse({ target_type: 'answer', target_id: plain.id, value: 1, score: 5 }),
      }),
    );
    const user = userEvent.setup({ delay: null });
    await renderApp(base);
    await screen.findByText('Une autre piste.');
    const up = await screen.findAllByRole('button', { name: 'Voter pour la réponse' });
    await user.click(up[1] as HTMLElement);

    expect(await screen.findByText('Score : 5')).toBeInTheDocument();
    const vote = callsTo(fetchMock, 'POST /votes')[0];
    expect(await vote?.clone().json()).toEqual({
      target_type: 'answer',
      target_id: plain.id,
      value: 1,
    });
    expect(up[1]).toHaveAttribute('aria-pressed', 'true');
  });

  it('starts from the vote the server says the viewer already cast, and a press retracts it', async () => {
    setLanguages(['fr-FR']);
    const voted = answer({ body_md: 'Une autre piste.', viewer_vote: 1, vote_score: 4 });
    let answerReads = 0;
    const fetchMock = member(
      readRoutes({
        [`GET ${key('/answers')}`]: () => {
          answerReads += 1;
          return page([voted, accepted]);
        },
        'DELETE /votes': () =>
          jsonResponse({ target_type: 'answer', target_id: voted.id, value: 0, score: 3 }),
      }),
    );
    const user = userEvent.setup({ delay: null });
    await renderApp(base);
    await screen.findByText('Une autre piste.');
    const up = (await screen.findAllByRole('button', { name: 'Voter pour la réponse' }))[1];
    expect(up).toHaveAttribute('aria-pressed', 'true');

    await user.click(up as HTMLElement);

    expect(await screen.findByText('Score : 3')).toBeInTheDocument();
    expect(callsTo(fetchMock, 'DELETE /votes')).toHaveLength(1);
    expect(callsTo(fetchMock, 'POST /votes')).toHaveLength(0);
    expect(up).toHaveAttribute('aria-pressed', 'false');
    await waitFor(() => {
      expect(answerReads).toBeGreaterThan(1);
    });
  });

  it('shows an existing downvote on the question', async () => {
    setLanguages(['fr-FR']);
    member(
      readRoutes({
        [`GET ${key()}`]: () => withEtag(question({ viewer_vote: -1 }), '"v1"'),
      }),
    );
    await renderApp(base);
    expect(await screen.findByRole('button', { name: 'Voter contre la question' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Voter pour la question' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('lets the question author accept an answer and refreshes', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = member(
      ownedRoutes({
        [`POST ${key('/accept')}`]: () =>
          jsonResponse(question({ author: owner, accepted_answer_id: plain.id })),
      }),
    );
    const user = userEvent.setup({ delay: null });
    await renderApp(base);
    const buttons = await screen.findAllByRole('button', { name: 'Ça a résolu mon problème' });
    await user.click(buttons[0] as HTMLElement);
    await waitFor(() => {
      expect(callsTo(fetchMock, `POST ${key('/accept')}`)).toHaveLength(1);
    });
    expect(
      await callsTo(fetchMock, `POST ${key('/accept')}`)[0]
        ?.clone()
        .json(),
    ).toEqual({ answer_id: expect.any(String) as string });
    expect(screen.getByRole('button', { name: 'Retirer l’acceptation' })).toBeInTheDocument();
  });

  it('does not offer accept to someone who is not the author', async () => {
    setLanguages(['fr-FR']);
    member(readRoutes());
    await renderApp(base);
    await screen.findAllByRole('button', { name: 'Voter pour la réponse' });
    expect(
      screen.queryByRole('button', { name: /Ça a résolu mon problème/ }),
    ).not.toBeInTheDocument();
  });

  it('explains a refused vote on one’s own content', async () => {
    setLanguages(['fr-FR']);
    member(readRoutes({ 'POST /votes': () => problemResponse(403, 'SELF_VOTE_FORBIDDEN') }));
    const user = userEvent.setup({ delay: null });
    await renderApp(base);
    const up = await screen.findAllByRole('button', { name: 'Voter pour la réponse' });
    await user.click(up[0] as HTMLElement);
    await expectAlert('Vous ne pouvez pas voter pour votre propre contenu.');
  });
});
