import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { callsTo, mockApi } from '../../test/api';
import { renderApp, setLanguages } from '../../test/render';
import { page, project } from './testFixtures';
import { validateBuildSearch } from './routeSearch';

const bob = {
  id: 'e3000000-0000-4000-8000-0000000000bb',
  username: 'bob',
  display_name: 'Bob',
};

async function card(name = 'kora-sdk') {
  return within((await screen.findByRole('link', { name })).closest('li') as HTMLElement);
}

describe('a project card', () => {
  it('says what the project is for, who makes it, where, and that it looks for people', async () => {
    setLanguages(['fr-FR']);
    mockApi({
      'GET /projects': () =>
        page([
          project({
            summary: 'Encaisser sans rien perdre',
            country_code: 'BF',
            open_needs_count: 3,
            team: [bob],
            team_count: 4,
          }),
        ]),
    });
    await renderApp('/build');
    const scope = await card();
    expect(scope.getByText('Encaisser sans rien perdre')).toBeVisible();
    // The purpose replaces the long description.
    expect(scope.queryByText('Un SDK pour les paiements mobiles.')).not.toBeInTheDocument();
    expect(scope.getByText('Burkina Faso')).toBeVisible();
    expect(scope.getByText('Cherche 3 personnes')).toHaveClass('build-seeks');
    expect(scope.getByText(/Équipe\s: Kofi Mensah, Bob et 3 autres/)).toBeInTheDocument();
    expect(scope.getByText('Go')).toBeVisible();
    // The name is written once: the cloth above it carries no second title.
    expect(scope.getAllByText('kora-sdk')).toHaveLength(1);
  });

  it('stays plain when nobody is looked for, and names a deleted owner as such', async () => {
    setLanguages(['en-US']);
    mockApi({
      'GET /projects': () =>
        page([
          project({
            open_needs_count: 0,
            owner: {
              id: '00000000-0000-0000-0000-000000000000',
              username: 'deleted-account',
              display_name: 'Membre supprimé',
              deleted: true,
            },
          }),
        ]),
    });
    await renderApp('/build');
    const scope = await card();
    expect(scope.getByText('No open request')).not.toHaveClass('build-seeks');
    expect(scope.getByText(/Team: Deleted member/)).toBeInTheDocument();
  });

  it('says on its card that a project is private', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /projects': () => page([project({ visibility: 'private' })]) });
    await renderApp('/build');
    expect((await card()).getByText('Privé')).toBeVisible();
  });

  it('wears the cover its owner chose, as a card and as a line', async () => {
    setLanguages(['fr-FR']);
    localStorage.clear();
    mockApi({ 'GET /projects': () => page([project({ cover: { variant: 14, family: 'maps' } })]) });
    const user = userEvent.setup({ delay: null });
    const { container } = await renderApp('/build');
    await card();
    const chosen = '.build-cover [fill="#1a7a70"]';
    expect(container.querySelector(chosen)).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Liste' }));
    expect(container.querySelector(`.build-cover-mini ${chosen.slice(13)}`)).not.toBeNull();
    localStorage.clear();
  });

  it('wears the same cloth on every visit', async () => {
    setLanguages(['fr-FR']);
    const cloth = async () => {
      mockApi({ 'GET /projects': () => page([project()]) });
      const { container, unmount } = await renderApp('/build');
      await card();
      const svg = container.querySelector('.build-cover svg')?.outerHTML ?? '';
      unmount();
      return svg.replace(/weave-[\w-]+/g, '');
    };
    const first = await cloth();
    expect(first).toContain('<path');
    expect(await cloth()).toBe(first);
  });
});

describe('the skill and technology filters', () => {
  const lastQuery = (fetchMock: ReturnType<typeof mockApi>) =>
    new URL(callsTo(fetchMock, 'GET /projects').at(-1)?.url ?? '').searchParams;

  it('filters by a technology that has a logo, and back, in the address', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({ 'GET /projects': () => page([project()]) });
    const user = userEvent.setup({ delay: null });
    const { router } = await renderApp('/build');
    await card();
    const group = within(screen.getByRole('group', { name: 'Techno' }));
    // Only what has an official logo is offered here: « Mobile money » is a subject.
    expect(group.getAllByRole('button')).toHaveLength(1);
    await user.click(group.getByRole('button', { name: /^Go\s*1$/ }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ technology: 'go' });
    });
    expect(lastQuery(fetchMock).get('technology')).toBe('go');
    const pressed = await screen.findByRole('button', { name: /^Go\s*1$/, pressed: true });
    await user.click(pressed);
    await waitFor(() => {
      expect(router.state.location.search).toEqual({});
    });
  });

  it('reads the skill from the address and asks the server for it', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({ 'GET /projects': () => page([project()]) });
    await renderApp('/build?skill=python');
    await card();
    expect(lastQuery(fetchMock).get('skill')).toBe('python');
    expect(screen.getByRole('button', { name: /Python$/ })).toBeVisible();
  });

  it('finds a subject of any profession under its readable name, and removes it', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({ 'GET /projects': () => page([project()]) });
    const user = userEvent.setup({ delay: null });
    const { router } = await renderApp('/build');
    await card();
    await user.type(screen.getByRole('combobox', { name: 'Compétence' }), 'embarqué,');
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ skill: 'embarque' });
    });
    expect(lastQuery(fetchMock).get('skill')).toBe('embarque');
    await user.click(await screen.findByRole('button', { name: /Embarqué$/ }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({});
    });
  });

  it('shows the same projects as a list, one per line', async () => {
    setLanguages(['fr-FR']);
    localStorage.clear();
    mockApi({ 'GET /projects': () => page([project()]) });
    const user = userEvent.setup({ delay: null });
    await renderApp('/build');
    await card();
    await user.click(screen.getByRole('button', { name: 'Liste' }));
    const list = screen.getByRole('list', { name: 'Projets' });
    expect(list).toHaveClass('ui-list');
    expect(within(list).getAllByRole('link')).toHaveLength(1);
    localStorage.clear();
  });

  it('drops a value that cannot be a tag', () => {
    expect(validateBuildSearch({ skill: 'go', technology: 'c++' })).toEqual({
      skill: 'go',
      technology: 'c++',
    });
    for (const bad of ['', 'Go', '../x', 'a b', 'x'.repeat(40), 3]) {
      expect(validateBuildSearch({ skill: bad, technology: bad })).toEqual({});
    }
  });
});
