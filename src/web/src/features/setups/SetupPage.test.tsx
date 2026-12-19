import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { callsTo, memberAccount, mockApi, problemResponse } from '../../test/api';
import { stubDialog } from '../../test/dialog';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import { selectOption } from '../../test/select';
import { member, setup, setupId } from './testFixtures';

const PAGE = `/connect/facons/${setupId}`;
const GET = `GET /setups/${setupId}`;
const user = userEvent.setup({ delay: null });
const title = { level: 1, name: 'Un agent relit, une personne décide' };
const own = () => setup({ author: { id: memberAccount.id, username: 'awa', display_name: 'awa' } });

beforeEach(() => {
  setLanguages(['fr-FR']);
  stubDialog();
});

describe('the page of a setup', () => {
  it('tells the steps, the facts and what broke, to a visitor too', async () => {
    mockApi({ [GET]: () => jsonResponse(setup()) });
    await renderApp(PAGE);
    expect(await screen.findByRole('heading', title)).toBeVisible();
    const trail = screen.getByRole('navigation', { name: 'Fil d’Ariane' });
    expect(within(trail).getByRole('link', { name: 'kofi' })).toHaveAttribute(
      'href',
      '/profils/kofi',
    );
    const steps = screen.getByRole('region', { name: 'Comment ça se passe' });
    expect(within(steps).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('region', { name: 'Ce qui a cassé' })).toHaveTextContent(
      'Un agent qui travaille des heures manque de mémoire.',
    );
    const facts = screen.getByRole('region', { name: 'Repères' });
    expect(facts).toHaveTextContent('Claude Code, Jupyter');
    expect(facts).toHaveTextContent('Données, IA');
    expect(screen.queryByRole('region', { name: 'La source' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Signaler' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Retirer' })).toBeNull();
  });

  it('shows the files as text: neither HTML nor Markdown is rendered', async () => {
    mockApi({ [GET]: () => jsonResponse(setup()) });
    await renderApp(PAGE);
    const files = await screen.findByRole('region', { name: 'Les fichiers' });
    expect(files).toHaveTextContent('<img src=x onerror=alert(1)> **QA**');
    expect(files.querySelector('img, strong')).toBeNull();
    expect(within(files).getByText('agents/qa.md')).toBeVisible();
  });

  it('draws twelve files at first, the others on demand', async () => {
    const files = Array.from({ length: 14 }, (_, i) => ({
      path: `rules/${String(i)}.md`,
      kind: 'rules' as const,
      content: 'Rule',
    }));
    mockApi({ [GET]: () => jsonResponse(setup({ files, file_count: 14 })) });
    await renderApp(PAGE);
    await screen.findByText('rules/11.md');
    expect(screen.queryByText('rules/12.md')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Afficher 2 fichiers de plus' }));
    expect(screen.getByText('rules/13.md')).toBeVisible();
  });

  it('explains that nothing installs itself, and gives the command of a repository', async () => {
    mockApi({
      [GET]: () =>
        jsonResponse(
          setup({
            source: 'github',
            github_url: 'https://github.com/nom/depot/tree/main/skills',
            files: [],
            file_count: 0,
          }),
        ),
    });
    await renderApp(PAGE);
    const source = await screen.findByRole('region', { name: 'La source' });
    const link = within(source).getByRole('link', { name: /^nom\/depot\/tree\/main\/skills/ });
    expect(link).toHaveAttribute('href', 'https://github.com/nom/depot/tree/main/skills');
    expect(link).toHaveAttribute('rel', expect.stringContaining('nofollow'));
    await user.click(screen.getByRole('button', { name: 'Reprendre cette façon de faire' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reprendre cette façon de faire' });
    expect(dialog).toHaveTextContent('Rien ne s’installe tout seul.');
    expect(dialog).toHaveTextContent('git clone https://github.com/nom/depot');
    expect(dialog).not.toHaveTextContent('tree/main');
  });

  it('makes no link of an address that is not a GitHub repository', async () => {
    mockApi({
      [GET]: () => jsonResponse(setup({ source: 'github', github_url: 'javascript:alert(1)' })),
    });
    await renderApp(PAGE);
    await screen.findByRole('heading', title);
    expect(screen.queryByRole('region', { name: 'La source' })).toBeNull();
    expect(document.querySelector('a[href^="javascript"]')).toBeNull();
  });

  it('is reported by another member', async () => {
    const path = `POST /setups/${setupId}/reports`;
    const fetchMock = member({
      [GET]: () => jsonResponse(setup()),
      [path]: () => new Response(null, { status: 204 }),
    });
    await renderApp(PAGE);
    await user.click(await screen.findByRole('button', { name: 'Signaler' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Signaler' }));
    await selectOption(
      dialog.getByRole('combobox', { name: /Motif/ }),
      'Lien ou contenu dangereux',
    );
    await user.click(dialog.getByRole('button', { name: 'Signaler' }));
    expect(await screen.findByText('Signalement envoyé')).toBeVisible();
    expect(await callsTo(fetchMock, path)[0]?.json()).toEqual({ reason: 'dangerous' });
  });

  it('is removed by its author, after a confirmation', async () => {
    const path = `DELETE /setups/${setupId}`;
    const fetchMock = member({
      [GET]: () => jsonResponse(own()),
      [path]: () => new Response(null, { status: 204 }),
    });
    const { router } = await renderApp(PAGE);
    await user.click(await screen.findByRole('button', { name: 'Retirer' }));
    expect(callsTo(fetchMock, path)).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Signaler' })).toBeNull();
    const dialog = screen.getByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Retirer' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/profils/awa');
    });
    expect(callsTo(fetchMock, path)).toHaveLength(1);
  });

  it('says when it is gone', async () => {
    mockApi({ [GET]: () => problemResponse(404, 'NOT_FOUND') });
    await renderApp(PAGE);
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Cette façon de travailler n’est plus là',
      }),
    ).toBeVisible();
  });
});
