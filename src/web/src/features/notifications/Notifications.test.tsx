import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { callsTo, memberSession, mockApi, problemResponse, type Routes } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import { addresses, allOn, answers, lineId, others } from './testFixtures';

const list = (items: unknown[], next: string | null = null) =>
  jsonResponse({ items, next_cursor: next });
const done = () => new Response(null, { status: 204 });
const member = (routes: Routes) =>
  mockApi({ 'GET /auth/session': () => jsonResponse(memberSession), ...routes });

describe('the bell', () => {
  beforeEach(() => {
    setLanguages(['fr-FR']);
  });

  it('says how many lines are not read, and leads to them', async () => {
    member({ 'GET /me/notifications/unread': () => jsonResponse({ unread: 3 }) });
    await renderApp('/aide');
    const bell = await screen.findByRole('link', { name: 'Notifications (3 non lues)' });
    expect(bell).toHaveAttribute('href', '/notifications');
    expect(screen.getByText('3')).toBeVisible();
  });

  it('stops counting at 99, and says nothing when there is nothing or when the count fails', async () => {
    member({ 'GET /me/notifications/unread': () => jsonResponse({ unread: 100 }) });
    const { unmount } = await renderApp('/aide');
    await screen.findByRole('link', { name: 'Notifications (99+ non lues)' });
    expect(screen.getByText('99+')).toBeVisible();
    unmount();
    for (const answer of [
      () => jsonResponse({ unread: 0 }),
      () => problemResponse(500, 'INTERNAL_ERROR'),
    ]) {
      const fetchMock = member({ 'GET /me/notifications/unread': answer });
      const view = await renderApp('/aide');
      await waitFor(() => {
        expect(callsTo(fetchMock, 'GET /me/notifications/unread')).not.toHaveLength(0);
      });
      const bell = await screen.findByRole('link', { name: 'Notifications' });
      expect(bell.parentElement).toHaveTextContent(/^$/);
      view.unmount();
    }
  });

  it('is not there for a visitor, and asks nothing', async () => {
    const fetchMock = mockApi();
    await renderApp('/aide');
    expect(await screen.findByRole('heading', { level: 1 })).toBeVisible();
    expect(screen.queryByRole('link', { name: /^Notifications \(/ })).toBeNull();
    expect(callsTo(fetchMock, 'GET /me/notifications/unread')).toHaveLength(0);
  });
});

describe('/notifications', () => {
  beforeEach(() => {
    setLanguages(['fr-FR']);
  });

  it('says what happened and where it leads, page after page', async () => {
    const pages = [list([answers], 'next-1'), list(others)];
    const fetchMock = member({ 'GET /me/notifications': () => pages.shift() ?? list([]) });
    const user = userEvent.setup({ delay: null });
    await renderApp('/notifications');
    expect(await screen.findByRole('link', { name: 'Comment paginer une API ?' })).toHaveAttribute(
      'href',
      `/questions/${answers.question_id ?? ''}`,
    );
    expect(screen.getByText('2 nouvelles réponses')).toBeVisible();
    expect(screen.getAllByRole('img', { name: 'Non lue' })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Voir plus' }));
    for (const [index, line] of others.entries()) {
      expect(await screen.findByRole('link', { name: line.title })).toHaveAttribute(
        'href',
        addresses[index],
      );
    }
    for (const text of [
      'Votre réponse est acceptée',
      'Une demande à examiner',
      'Votre demande est acceptée',
      'Un nouveau message',
      'Un nouveau besoin',
    ]) {
      expect(screen.getByText(text)).toBeVisible();
    }
    expect(screen.getAllByRole('img', { name: 'Non lue' })).toHaveLength(1);
    const urls = callsTo(fetchMock, 'GET /me/notifications').map((request) => request.url);
    expect(urls.some((url) => url.includes('cursor=next-1'))).toBe(true);
  });

  it('marks a line as read when it is opened, and not one already read', async () => {
    const [accepted] = others;
    const fetchMock = member({
      'GET /me/notifications': () => list([answers, accepted]),
      [`POST /me/notifications/${lineId(1)}/read`]: done,
    });
    const user = userEvent.setup({ delay: null });
    const { unmount } = await renderApp('/notifications');
    await user.click(await screen.findByRole('link', { name: answers.title }));
    await waitFor(() => {
      expect(callsTo(fetchMock, `POST /me/notifications/${lineId(1)}/read`)).toHaveLength(1);
    });
    unmount();
    await renderApp('/notifications');
    await user.click(await screen.findByRole('link', { name: 'Quel ORM en Go ?' }));
    expect(callsTo(fetchMock, `POST /me/notifications/${lineId(2)}/read`)).toHaveLength(0);
  });

  it('marks everything as read, up to the latest line on the page', async () => {
    let read = false;
    const fetchMock = member({
      'GET /me/notifications': () => list([{ ...answers, read }]),
      'GET /me/notifications/unread': () => jsonResponse({ unread: read ? 0 : 1 }),
      'POST /me/notifications/read': () => {
        read = true;
        return done();
      },
    });
    const user = userEvent.setup({ delay: null });
    await renderApp('/notifications');
    await user.click(await screen.findByRole('button', { name: 'Tout marquer comme lu' }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Tout marquer comme lu' })).toBeNull();
    });
    expect(screen.queryByRole('img', { name: 'Non lue' })).toBeNull();
    expect(await screen.findByRole('link', { name: 'Notifications' })).toBeVisible();
    const [request] = callsTo(fetchMock, 'POST /me/notifications/read');
    // The moment goes back as it came, microseconds included.
    expect(await request?.json()).toEqual({ up_to: answers.last_at });
  });

  it('says so when marking fails', async () => {
    member({
      'GET /me/notifications': () => list([answers]),
      'POST /me/notifications/read': () => problemResponse(429, 'RATE_LIMITED'),
    });
    const user = userEvent.setup({ delay: null });
    await renderApp('/notifications');
    await user.click(await screen.findByRole('button', { name: 'Tout marquer comme lu' }));
    expect(await screen.findByText(/Trop de/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Non lue' })).toBeVisible();
  });

  it('says when there is nothing, offers to try again, and asks a visitor to sign in', async () => {
    const answersInTurn = [problemResponse(500, 'INTERNAL_ERROR'), list([])];
    member({ 'GET /me/notifications': () => answersInTurn.shift() ?? list([]) });
    const user = userEvent.setup({ delay: null });
    const { unmount } = await renderApp('/notifications');
    await user.click(await screen.findByRole('button', { name: /Réessayer/ }));
    expect(await screen.findByText('Rien de nouveau pour l’instant')).toBeVisible();
    unmount();

    const fetchMock = mockApi();
    await renderApp('/notifications');
    expect(
      await screen.findByRole('link', { name: 'Se connecter pour voir vos notifications' }),
    ).toHaveAttribute('href', '/connexion?next=%2Fnotifications');
    expect(callsTo(fetchMock, 'GET /me/notifications')).toHaveLength(0);
  });
});

describe('the settings of the notifications', () => {
  beforeEach(() => {
    setLanguages(['fr-FR']);
  });

  it('turns one kind off and leaves the others', async () => {
    const fetchMock = member({
      'GET /me/notifications/settings': () => jsonResponse(allOn),
      'PATCH /me/notifications/settings': () => jsonResponse({ ...allOn, project_message: false }),
    });
    const user = userEvent.setup({ delay: null });
    await renderApp('/parametres#notifications');
    const messages = await screen.findByRole('switch', { name: 'Messages dans vos projets' });
    expect(screen.getAllByRole('switch')).toHaveLength(6);
    expect(messages).toBeChecked();
    await user.click(messages);
    await waitFor(() => {
      expect(messages).not.toBeChecked();
    });
    expect(screen.getByRole('switch', { name: 'Réponses à vos questions' })).toBeChecked();
    const [request] = callsTo(fetchMock, 'PATCH /me/notifications/settings');
    expect(await request?.json()).toEqual({ project_message: false });
  });

  it('keeps the choice and says so when it is not saved, and offers to try again', async () => {
    const reads = [problemResponse(500, 'INTERNAL_ERROR'), jsonResponse(allOn)];
    member({
      'GET /me/notifications/settings': () => reads.shift() ?? jsonResponse(allOn),
      'PATCH /me/notifications/settings': () => problemResponse(429, 'RATE_LIMITED'),
    });
    const user = userEvent.setup({ delay: null });
    await renderApp('/parametres#notifications');
    await user.click(await screen.findByRole('button', { name: /Réessayer/ }));
    const answer = await screen.findByRole('switch', { name: 'Réponses à vos questions' });
    await user.click(answer);
    expect(await screen.findByText(/Trop de/)).toBeInTheDocument();
    expect(answer).toBeChecked();
  });
});
