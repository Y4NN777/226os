import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { callsTo, mockApi, problemResponse } from '../../test/api';
import { stubDialog } from '../../test/dialog';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import { selectOption } from '../../test/select';
import { member, memberAccount, project, projectId } from '../build/testFixtures';
import { channel, collabRoutes, message, messageId, ownMessage } from '../collab/testFixtures';
import { article, articleId } from '../learn/testFixtures';
import { ownReading, reading } from '../readings/testFixtures';
import { answer, page, question, questionId, withEtag } from '../solve/testFixtures';

const channelPage = `/build/${projectId}?tab=channels`;
const messagePath = `POST /channel-messages/${messageId}/reports`;
const done = () => new Response(null, { status: 204 });

async function openMessage(answer: () => Response = done) {
  const fetchMock = member({
    ...collabRoutes([channel()], [ownMessage(), message()]),
    [messagePath]: answer,
  });
  const user = userEvent.setup({ delay: null });
  await renderApp(channelPage);
  // Looked up inside the conversation: an accessible-name query over the whole page is slow.
  await screen.findByText('Je prends les tests.');
  const flag = within(screen.getByRole('log')).getByRole('button', {
    name: 'Signaler ce message, Kofi Mensah',
  });
  return { user, fetchMock, flag };
}

async function dialogOf(user: ReturnType<typeof userEvent.setup>, flag: HTMLElement) {
  await user.click(flag);
  return within(await screen.findByRole('dialog', { name: 'Signaler' }));
}

describe('reporting', () => {
  beforeEach(() => {
    setLanguages(['fr-FR']);
    stubDialog();
  });

  it('sends a reason and a sentence, then says so where the flag was', async () => {
    const { user, fetchMock, flag } = await openMessage();
    const dialog = await dialogOf(user, flag);
    expect(dialog.getByText(/Personne ne saura que cela vient de vous/)).toBeVisible();
    await selectOption(dialog.getByRole('combobox', { name: /Motif/ }), 'Insulte ou harcèlement');
    await user.type(dialog.getByRole('textbox', { name: /Précision/ }), ' Deuxième fois. ');
    await user.click(dialog.getByRole('button', { name: 'Signaler' }));
    const sent = await screen.findByText('Signalement envoyé');
    expect(sent.closest('[role="status"]')).toHaveFocus();
    expect(screen.queryByRole('button', { name: /^Signaler ce message/ })).toBeNull();
    const [request] = callsTo(fetchMock, messagePath);
    expect(await request?.json()).toEqual({ reason: 'harassment', comment: 'Deuxième fois.' });
  });

  it('opens from the keyboard and asks for a reason before sending', async () => {
    const { user, fetchMock, flag } = await openMessage();
    flag.focus();
    await user.keyboard('{Enter}');
    const dialog = within(await screen.findByRole('dialog', { name: 'Signaler' }));
    await user.click(dialog.getByRole('button', { name: 'Signaler' }));
    expect(await dialog.findByText('Choisissez un motif.')).toBeInTheDocument();
    expect(callsTo(fetchMock, messagePath)).toHaveLength(0);
    await user.click(dialog.getByRole('button', { name: 'Annuler' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('says when the content was already reported, and keeps the form on any other refusal', async () => {
    let answer = () => problemResponse(429, 'RATE_LIMITED');
    const { user, flag } = await openMessage(() => answer());
    const dialog = await dialogOf(user, flag);
    await selectOption(dialog.getByRole('combobox', { name: /Motif/ }), 'Publicité');
    await user.click(dialog.getByRole('button', { name: 'Signaler' }));
    expect(await dialog.findByText(/Trop de/)).toBeInTheDocument();
    answer = () => problemResponse(409, 'STATE_CONFLICT');
    await user.click(dialog.getByRole('button', { name: 'Signaler' }));
    expect(await screen.findByText('Vous avez déjà signalé ce contenu.')).toBeInTheDocument();
  });

  it('offers no flag on one’s own message, and tells its author that it was hidden', async () => {
    member(collabRoutes([channel()], [ownMessage({ hidden: true })]));
    await renderApp(channelPage);
    const row = within(await screen.findByRole('log'));
    expect(row.getByText(/^Masqué par la modération/)).toBeVisible();
    expect(row.getByText('Je prends les tests.')).toBeVisible();
    expect(row.queryByRole('button', { name: /Signaler/ })).toBeNull();
  });

  it('offers no flag to a visitor', async () => {
    mockApi(collabRoutes([channel({ audience: 'public', can_write: false })], [message()]));
    await renderApp(channelPage);
    expect(await within(await screen.findByRole('log')).findByText('l’import')).toBeVisible();
    expect(screen.queryByRole('button', { name: /Signaler/ })).toBeNull();
  });

  it('reports a shared reading, but not one’s own', async () => {
    const path = `POST /learn/readings/${reading(1).id}/reports`;
    const fetchMock = member({
      'GET /learn/industry-links': () => jsonResponse({ items: [], next_cursor: null, themes: [] }),
      'GET /learn/readings': () =>
        jsonResponse({ items: [reading(1), ownReading(2)], next_cursor: null }),
      [path]: done,
    });
    const user = userEvent.setup({ delay: null });
    await renderApp('/apprendre/a-suivre');
    const flag = await screen.findByRole('button', { name: /^Signaler/ });
    expect(flag).toHaveAccessibleName('Signaler «\u00A0Lecture 1\u00A0»');
    const dialog = await dialogOf(user, flag);
    await selectOption(
      dialog.getByRole('combobox', { name: /Motif/ }),
      'Lien ou contenu dangereux',
    );
    await user.click(dialog.getByRole('button', { name: 'Signaler' }));
    expect(await screen.findByText('Signalement envoyé')).toBeInTheDocument();
    expect(await callsTo(fetchMock, path)[0]?.json()).toEqual({ reason: 'dangerous' });
  });

  const mine = { id: memberAccount.id, username: 'awa', display_name: 'Awa Traoré' };
  const answers = [
    answer(),
    answer({ id: 'c0000000-0000-4000-8000-000000000002', body_md: 'La mienne.', author: mine }),
  ];
  const projectRoutes = (body = project()) => ({
    [`GET /projects/${projectId}`]: () => jsonResponse(body),
    [`GET /projects/${projectId}/contribution-needs`]: () => page([]),
  });
  const cases = [
    {
      what: 'a question',
      at: `/questions/${questionId}`,
      to: `POST /questions/${questionId}/reports`,
      theirs: { [`GET /questions/${questionId}`]: () => withEtag(question(), '"v1"') },
      own: { [`GET /questions/${questionId}`]: () => withEtag(question({ author: mine }), '"v1"') },
      ready: 'Webhook non reçu après un paiement',
    },
    {
      what: 'an article',
      at: `/apprendre/articles/${articleId}`,
      to: `POST /learn/articles/${articleId}/reports`,
      theirs: { [`GET /learn/articles/${articleId}`]: () => jsonResponse(article()) },
      own: { [`GET /learn/articles/${articleId}`]: () => jsonResponse(article({ author: mine })) },
      ready: 'Vérifier un webhook signé',
    },
    {
      what: 'a project',
      at: `/build/${projectId}`,
      to: `POST /projects/${projectId}/reports`,
      theirs: projectRoutes(),
      own: projectRoutes(project({ owner: mine })),
      ready: 'kora-sdk',
    },
  ];

  it.each(cases)('reports $what from its page', async ({ at, to, theirs }) => {
    const fetchMock = member({ ...theirs, [to]: done });
    const user = userEvent.setup({ delay: null });
    await renderApp(at);
    const dialog = await dialogOf(user, await screen.findByRole('button', { name: 'Signaler' }));
    await selectOption(dialog.getByRole('combobox', { name: /Motif/ }), 'Publicité');
    await user.click(dialog.getByRole('button', { name: 'Signaler' }));
    expect(await screen.findByText('Signalement envoyé')).toBeInTheDocument();
    expect(await callsTo(fetchMock, to)[0]?.json()).toEqual({ reason: 'spam' });
  });

  it.each(cases)('offers no flag on $what to its author, nor to a visitor', async (one) => {
    member(one.own);
    const { unmount } = await renderApp(one.at);
    await screen.findByRole('heading', { level: 1, name: one.ready });
    await screen.findByRole('button', { name: 'Awa Traoré' });
    expect(screen.queryByRole('button', { name: 'Signaler' })).toBeNull();
    unmount();
    mockApi(one.theirs);
    await renderApp(one.at);
    await screen.findByRole('heading', { level: 1, name: one.ready });
    expect(screen.queryByRole('button', { name: 'Signaler' })).toBeNull();
  });

  it('reports the answer of somebody else, named after its author', async () => {
    const path = `POST /answers/${answer().id}/reports`;
    const fetchMock = member({
      [`GET /questions/${questionId}`]: () => withEtag(question({ answer_count: 2 }), '"v1"'),
      [`GET /questions/${questionId}/answers`]: () => page(answers),
      [path]: done,
    });
    const user = userEvent.setup({ delay: null });
    await renderApp(`/questions/${questionId}`);
    const list = within(await screen.findByRole('list', { name: 'Réponses' }));
    const flags = await list.findAllByRole('button', { name: /^Signaler/ });
    expect(flags).toHaveLength(1);
    expect(flags[0]).toHaveAccessibleName('Signaler cette réponse, Fatou Diallo');
    const dialog = await dialogOf(user, flags[0] as HTMLElement);
    await selectOption(dialog.getByRole('combobox', { name: /Motif/ }), 'Autre raison');
    await user.click(dialog.getByRole('button', { name: 'Signaler' }));
    expect(await list.findByText('Signalement envoyé')).toBeInTheDocument();
    expect(await callsTo(fetchMock, path)[0]?.json()).toEqual({ reason: 'other' });
  });
});
