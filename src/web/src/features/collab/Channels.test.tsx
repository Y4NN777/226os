import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { callsTo, mockApi, problemResponse } from '../../test/api';
import { stubDialog } from '../../test/dialog';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import { member, owner, page, projectId } from '../build/testFixtures';
import {
  base,
  channel,
  collabRoutes,
  message,
  messageId,
  news,
  ownMessage,
  talkId,
} from './testFixtures';

const address = `/build/${projectId}?tab=channels`;
const messages = `/channels/${talkId}/messages`;
const bodyOf = async (request: Request | undefined) => (await request?.clone().json()) as unknown;

async function open(path = address) {
  const user = userEvent.setup({ delay: null });
  await renderApp(path);
  return user;
}

describe('Channels', () => {
  beforeEach(() => {
    setLanguages(['fr-FR']);
    stubDialog();
  });

  it('opens the discussion, oldest message first, with the role and the formatting', async () => {
    member(collabRoutes([news(), channel()], [ownMessage(), message()]));
    await open();
    expect(await screen.findByRole('heading', { level: 2, name: 'Discussion' })).toBeVisible();
    const rows = within(await screen.findByRole('log')).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('Kofi Mensah');
    expect(rows[0]).toHaveTextContent('Responsable');
    expect(within(rows[0] as HTMLElement).getByText('l’import').tagName).toBe('STRONG');
    expect(rows[1]).toHaveTextContent('Je prends les tests.');
  });

  it('never turns the text of a message into markup', async () => {
    member(
      collabRoutes(
        [channel()],
        [message({ body: '<img src=x onerror=alert(1)> [a](javascript:alert(1))' })],
      ),
    );
    await open();
    const log = await screen.findByRole('log');
    expect(log.querySelector('img')).toBeNull();
    expect(log.querySelector('a[href^="javascript"]')).toBeNull();
  });

  it('groups the channels of the needs and opens the one of the address', async () => {
    const need = channel({
      id: 'e4000000-0000-4000-8000-000000000003',
      kind: 'need',
      name: 'Écrire les tests',
    });
    member({
      ...collabRoutes([channel(), need]),
      [`GET /channels/${need.id}/messages`]: () => page([]),
    });
    await open(`${address}&channel=${need.id}`);
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Écrire les tests' }),
    ).toBeVisible();
    const list = screen.getByRole('navigation', { name: 'Canaux du projet' });
    expect(within(list).getByText('Par besoin')).toBeVisible();
    expect(within(list).getByRole('link', { name: 'Écrire les tests' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('sends with Enter, keeps Shift+Enter in the text, then clears the field', async () => {
    const fetchMock = member({
      ...collabRoutes([channel()]),
      [`POST ${messages}`]: () => jsonResponse(ownMessage(), { status: 201 }),
    });
    const user = await open();
    const field = await screen.findByRole('textbox', { name: 'Votre message' });
    await user.type(field, 'Bonjour{Shift>}{Enter}{/Shift}à tous{Enter}');
    await waitFor(() => {
      expect(field).toHaveValue('');
    });
    const [request] = callsTo(fetchMock, `POST ${messages}`);
    expect(await bodyOf(request)).toEqual({ body: 'Bonjour\nà tous' });
    expect(request?.headers.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('refuses a blank message and keeps a message that failed, with the same key', async () => {
    let attempts = 0;
    const fetchMock = member({
      ...collabRoutes([channel()]),
      [`POST ${messages}`]: () => {
        attempts += 1;
        return attempts === 1
          ? problemResponse(500, 'INTERNAL_ERROR')
          : jsonResponse(ownMessage(), { status: 201 });
      },
    });
    const user = await open();
    const field = await screen.findByRole('textbox', { name: 'Votre message' });
    await user.type(field, '  {Enter}');
    expect(await screen.findByText(/^De 1 à 4.000 caractères\.$/)).toBeVisible();
    expect(callsTo(fetchMock, `POST ${messages}`)).toHaveLength(0);
    await user.clear(field);
    await user.type(field, 'Bonjour');
    await user.click(screen.getByRole('button', { name: 'Envoyer' }));
    await waitFor(() => {
      expect(callsTo(fetchMock, `POST ${messages}`)).toHaveLength(1);
    });
    expect(await screen.findByText(/réessayez/i)).toBeVisible();
    expect(field).toHaveValue('Bonjour');
    await user.click(screen.getByRole('button', { name: 'Envoyer' }));
    await waitFor(() => {
      expect(field).toHaveValue('');
    });
    const keys = callsTo(fetchMock, `POST ${messages}`).map((request) =>
      request.headers.get('Idempotency-Key'),
    );
    expect(new Set(keys).size).toBe(1);
  });

  it('lets a member delete their own message only, after a confirmation', async () => {
    const own = ownMessage();
    const path = `/channel-messages/${own.id}`;
    const fetchMock = member({
      ...collabRoutes([channel()], [own, message()]),
      [`DELETE ${path}`]: () => new Response(null, { status: 204 }),
    });
    const user = await open();
    expect(await screen.findByText('Je prends les tests.')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Supprimer le message de Kofi Mensah' }),
    ).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Supprimer le message de Awa Traoré' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Son texte sera effacé définitivement.');
    expect(callsTo(fetchMock, `DELETE ${path}`)).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: 'Supprimer' }));
    await waitFor(() => {
      expect(callsTo(fetchMock, `DELETE ${path}`)).toHaveLength(1);
    });
  });

  it('lets the owner remove any message', async () => {
    const path = `/channel-messages/${messageId}`;
    owner({
      ...collabRoutes([channel()], [message({ author: ownMessage().author })]),
      [`DELETE ${path}`]: () => new Response(null, { status: 204 }),
    });
    const user = await open();
    await user.click(
      await screen.findByRole('button', { name: 'Supprimer le message de Awa Traoré' }),
    );
    expect(await screen.findByRole('alertdialog')).toHaveTextContent(
      'Plus personne ne le verra dans ce canal.',
    );
  });

  it('asks before more people can read, and not before fewer can', async () => {
    const path = `/channels/${talkId}`;
    const fetchMock = owner({
      ...collabRoutes([channel()]),
      [`PATCH ${path}`]: () => jsonResponse(channel({ audience: 'team' })),
    });
    const user = await open();
    const choose = async (name: string) => {
      await user.click(await screen.findByRole('combobox', { name: 'Qui peut lire' }));
      await user.click(await screen.findByRole('option', { name }));
    };
    await choose('Tout le monde');
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('y compris ceux déjà écrits');
    expect(callsTo(fetchMock, `PATCH ${path}`)).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: 'Ouvrir le canal' }));
    await waitFor(() => {
      expect(callsTo(fetchMock, `PATCH ${path}`)).toHaveLength(1);
    });
    expect(await bodyOf(callsTo(fetchMock, `PATCH ${path}`)[0])).toEqual({ audience: 'public' });
    await choose('Équipe seulement');
    await waitFor(() => {
      expect(callsTo(fetchMock, `PATCH ${path}`)).toHaveLength(2);
    });
  });

  it('lets the owner open a channel, for the team unless said otherwise', async () => {
    let taken = true;
    const path = `${base}/channels`;
    const fetchMock = owner({
      ...collabRoutes([channel()]),
      [`POST ${path}`]: () => {
        if (!taken)
          return jsonResponse(channel({ kind: 'custom', name: 'Mobile', audience: 'team' }), {
            status: 201,
          });
        taken = false;
        return problemResponse(409, 'STATE_CONFLICT', {
          violations: [{ field: '/name', code: 'duplicate' }],
        });
      },
    });
    const user = await open();
    await user.click(await screen.findByRole('button', { name: 'Nouveau canal' }));
    const create = screen.getByRole('button', { name: 'Créer le canal' });
    await user.click(create);
    expect(await screen.findByText('De 2 à 40 caractères.')).toBeVisible();
    await user.type(screen.getByRole('textbox', { name: /Nom du canal/ }), 'Mobile');
    await user.click(create);
    expect(await screen.findByText('Un canal ouvert porte déjà ce nom.')).toBeVisible();
    await user.click(create);
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Créer le canal' })).toBeNull();
    });
    expect(await bodyOf(callsTo(fetchMock, `POST ${path}`)[1])).toEqual({
      name: 'Mobile',
      audience: 'team',
    });
  });

  it('offers a visitor to sign in and come back to the channel', async () => {
    mockApi(collabRoutes([news()]));
    await open();
    const link = await screen.findByRole('link', { name: 'Se connecter pour écrire' });
    expect(decodeURIComponent(link.getAttribute('href') ?? '')).toContain(
      `/build/${projectId}?tab=channels&channel=`,
    );
    expect(screen.queryByRole('textbox', { name: 'Votre message' })).toBeNull();
  });

  it('explains why a member cannot write in the announcements or an archived channel', async () => {
    member(collabRoutes([news()]));
    const { unmount } = await renderApp(address);
    expect(await screen.findByText(/Les annonces sont écrites par/)).toBeVisible();
    unmount();
    member(collabRoutes([channel({ can_write: false, archived_at: '2026-12-19T12:00:00Z' })]));
    await open();
    expect(await screen.findByText(/Ce canal est archivé/)).toBeVisible();
  });

  it('says when there is nothing to read, and can retry a failure', async () => {
    let down = true;
    mockApi({
      ...collabRoutes([]),
      [`GET ${base}/channels`]: () =>
        down ? problemResponse(500, 'INTERNAL_ERROR') : jsonResponse({ items: [] }),
    });
    const user = await open();
    const retry = await screen.findByRole('button', { name: 'Réessayer' });
    down = false;
    await user.click(retry);
    expect(await screen.findByText('Aucun canal à lire')).toBeVisible();
  });

  it('loads older messages above', async () => {
    const older = message({ id: 'e5000000-0000-4000-8000-000000000009', body: 'Le tout premier' });
    member({
      ...collabRoutes([channel()]),
      [`GET ${messages}`]: (request: Request) =>
        new URL(request.url).searchParams.has('cursor') ? page([older]) : page([message()], 'next'),
    });
    const user = await open();
    await user.click(await screen.findByRole('button', { name: 'Messages plus anciens' }));
    await screen.findByText('Le tout premier');
    expect(within(screen.getByRole('log')).getAllByRole('listitem')[0]).toHaveTextContent(
      'Le tout premier',
    );
  });
});
