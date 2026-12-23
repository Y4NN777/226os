import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { callsTo, memberSession, mockApi, problemResponse, type Routes } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import { member, memberAccount, project, projectId } from '../build/testFixtures';
import { followedPerson, followedProject } from './testFixtures';

const projectFollow = `/projects/${projectId}/follow`;
const done = () => new Response(null, { status: 204 });
const list = (items: unknown[], next: string | null = null) =>
  jsonResponse({ items, next_cursor: next });

/** Routes of one target whose state follows what was last sent. */
function followable(path: string, state: { following: boolean; followers?: number }): Routes {
  const now = { ...state };
  const turn = (following: boolean) => () => {
    now.following = following;
    if (now.followers !== undefined) now.followers += following ? 1 : -1;
    return done();
  };
  return {
    [`GET ${path}`]: () => jsonResponse(now),
    [`PUT ${path}`]: turn(true),
    [`DELETE ${path}`]: turn(false),
  };
}

const profile = (username: string) => ({
  username,
  display_name: 'Kofi Mensah',
  profile_visibility: 'public',
  joined_at: '2026-11-01T10:00:00Z',
});

describe('following', () => {
  beforeEach(() => {
    setLanguages(['fr-FR']);
  });

  it('follows a project, then stops, and shows how many do', async () => {
    const fetchMock = member({
      [`GET /projects/${projectId}`]: () => jsonResponse(project()),
      ...followable(projectFollow, { following: false, followers: 1 }),
    });
    const user = userEvent.setup({ delay: null });
    await renderApp(`/build/${projectId}`);
    const follow = await screen.findByRole('button', { name: 'Suivre' });
    expect(screen.getByText('Suivi par 1 membre')).toBeVisible();
    await user.click(follow);
    const stop = await screen.findByRole('button', { name: 'Ne plus suivre' });
    expect(await screen.findByText('Suivi par 2 membres')).toBeVisible();
    expect(callsTo(fetchMock, `PUT ${projectFollow}`)).toHaveLength(1);
    await user.click(stop);
    expect(await screen.findByRole('button', { name: 'Suivre' })).toBeVisible();
    expect(callsTo(fetchMock, `DELETE ${projectFollow}`)).toHaveLength(1);
  });

  it('gives the owner the number, never the button, and says nothing of nobody', async () => {
    const own = project({
      owner: { id: memberAccount.id, username: 'awa', display_name: 'Awa Traoré' },
    });
    member({
      [`GET /projects/${projectId}`]: () => jsonResponse(own),
      [`GET ${projectFollow}`]: () => jsonResponse({ following: false, followers: 3 }),
    });
    const { unmount } = await renderApp(`/build/${projectId}`);
    expect(await screen.findByText('Suivi par 3 membres')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Suivre' })).toBeNull();
    unmount();

    member({
      [`GET /projects/${projectId}`]: () => jsonResponse(project()),
      [`GET ${projectFollow}`]: () => jsonResponse({ following: false, followers: 0 }),
    });
    await renderApp(`/build/${projectId}`);
    expect(await screen.findByRole('button', { name: 'Suivre' })).toBeVisible();
    expect(screen.queryByText(/Suivi par/)).toBeNull();
  });

  it('asks nothing for a visitor', async () => {
    const fetchMock = mockApi({ [`GET /projects/${projectId}`]: () => jsonResponse(project()) });
    await renderApp(`/build/${projectId}`);
    expect(await screen.findByRole('heading', { level: 1 })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Suivre' })).toBeNull();
    expect(callsTo(fetchMock, `GET ${projectFollow}`)).toHaveLength(0);
  });

  it('follows a person, without a number, and never oneself', async () => {
    const fetchMock = member({
      'GET /profiles/kofi': () => jsonResponse(profile('kofi')),
      ...followable('/profiles/kofi/follow', { following: false }),
    });
    const user = userEvent.setup({ delay: null });
    const { unmount } = await renderApp('/profils/kofi');
    await user.click(await screen.findByRole('button', { name: 'Suivre' }));
    expect(await screen.findByRole('button', { name: 'Ne plus suivre' })).toBeVisible();
    expect(callsTo(fetchMock, 'PUT /profiles/kofi/follow')).toHaveLength(1);
    expect(screen.queryByText(/Suivi par/)).toBeNull();
    unmount();

    const own = member({ 'GET /profiles/awa': () => jsonResponse(profile('awa')) });
    await renderApp('/profils/awa');
    expect(await screen.findByRole('heading', { level: 1 })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Suivre' })).toBeNull();
    expect(callsTo(own, 'GET /profiles/awa/follow')).toHaveLength(0);
  });

  it('says so when it fails, and leaves the button as it was', async () => {
    member({
      [`GET /projects/${projectId}`]: () => jsonResponse(project()),
      [`GET ${projectFollow}`]: () => jsonResponse({ following: false, followers: 0 }),
      [`PUT ${projectFollow}`]: () => problemResponse(429, 'RATE_LIMITED'),
    });
    const user = userEvent.setup({ delay: null });
    await renderApp(`/build/${projectId}`);
    await user.click(await screen.findByRole('button', { name: 'Suivre' }));
    expect(await screen.findByText(/Trop de/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Suivre' })).toBeEnabled();
  });
});

describe('/suivis', () => {
  beforeEach(() => {
    setLanguages(['fr-FR']);
  });

  /** Answers the two lists apart, each from its own pages. */
  function lists(projects: Response[], people: Response[], routes: Routes = {}) {
    return mockApi({
      'GET /auth/session': () => jsonResponse(memberSession),
      'GET /me/follows': (request) => {
        const kind = new URL(request.url).searchParams.get('kind');
        const next = (kind === 'project' ? projects : people).shift();
        return next ?? list([]);
      },
      ...routes,
    });
  }

  it('lists projects and people apart, page after page', async () => {
    const fetchMock = lists(
      [list([followedProject(1)], 'next-1'), list([followedProject(2)])],
      [list([followedPerson])],
    );
    const user = userEvent.setup({ delay: null });
    await renderApp('/suivis');
    const projects = await screen.findByRole('region', { name: 'Projets' });
    expect(within(projects).getByRole('link', { name: 'Projet 1' })).toHaveAttribute(
      'href',
      `/build/${followedProject(1).project?.id ?? ''}`,
    );
    const people = await screen.findByRole('region', { name: 'Personnes' });
    expect(within(people).getByRole('link', { name: 'Kofi Mensah' })).toHaveAttribute(
      'href',
      '/profils/kofi',
    );
    expect(screen.getByText(/Personne d’autre que vous/)).toBeVisible();
    await user.click(within(projects).getByRole('button', { name: 'Voir plus' }));
    expect(await within(projects).findByRole('link', { name: 'Projet 2' })).toBeVisible();
    const urls = callsTo(fetchMock, 'GET /me/follows').map((request) => request.url);
    expect(urls.some((url) => url.includes('cursor=next-1') && url.includes('kind=project'))).toBe(
      true,
    );
  });

  it('stops following from the list', async () => {
    const id = followedProject(1).project?.id ?? '';
    const fetchMock = lists([list([followedProject(1)])], [list([followedPerson])], {
      [`DELETE /projects/${id}/follow`]: done,
    });
    const user = userEvent.setup({ delay: null });
    await renderApp('/suivis');
    await user.click(await screen.findByRole('button', { name: 'Ne plus suivre Projet 1' }));
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Projet 1' })).toBeNull();
    });
    expect(callsTo(fetchMock, `DELETE /projects/${id}/follow`)).toHaveLength(1);
  });

  it('shows where to start when nothing is followed', async () => {
    lists([], []);
    await renderApp('/suivis');
    expect(await screen.findByText('Vous ne suivez rien pour l’instant')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Voir les projets' })).toHaveAttribute(
      'href',
      '/build',
    );
  });

  it('offers to try again when a list fails, and asks a visitor to sign in', async () => {
    lists([problemResponse(500, 'INTERNAL_ERROR')], [list([followedPerson])]);
    const user = userEvent.setup({ delay: null });
    const { unmount } = await renderApp('/suivis');
    await user.click(await screen.findByRole('button', { name: /Réessayer/ }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Réessayer/ })).toBeNull();
    });
    unmount();

    const fetchMock = mockApi();
    await renderApp('/suivis');
    expect(
      await screen.findByRole('link', { name: 'Se connecter pour voir vos suivis' }),
    ).toHaveAttribute('href', '/connexion?next=%2Fsuivis');
    expect(callsTo(fetchMock, 'GET /me/follows')).toHaveLength(0);
  });
});
