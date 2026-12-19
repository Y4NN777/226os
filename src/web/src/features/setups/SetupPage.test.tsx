import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { callsTo, memberAccount, mockApi, problemResponse } from '../../test/api';
import { stubDialog } from '../../test/dialog';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import { selectOption } from '../../test/select';
import { catchDownloads } from './testDownloads';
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
    expect(within(dialog).queryByRole('button', { name: 'Tout télécharger' })).toBeNull();
  });

  it('offers the files in one zip, and one text to copy when there is a single file or none', async () => {
    const saved = catchDownloads();
    mockApi({ [GET]: () => jsonResponse(setup()) });
    const view = await renderApp(PAGE);
    const take = async () => {
      await user.click(
        await screen.findByRole('button', { name: 'Reprendre cette façon de faire' }),
      );
      return screen.findByRole('dialog', { name: 'Reprendre cette façon de faire' });
    };
    const dialog = await take();
    expect(dialog).toHaveTextContent('Rien ne s’installe tout seul. Téléchargez les fichiers');
    await user.click(within(dialog).getByRole('button', { name: 'Tout télécharger' }));
    expect(saved.map(({ name }) => name)).toEqual(['un-agent-relit-une-personne-decide.zip']);
    expect(await within(dialog).findByText('Zip prêt')).toBeVisible();
    view.unmount();

    const only = [{ path: 'AGENTS.md', kind: 'rules' as const, content: 'Un test d’abord.' }];
    mockApi({
      [GET]: () => jsonResponse(setup({ source: 'text', files: only, file_count: 1 })),
    });
    const single = await renderApp(PAGE);
    const text = await take();
    expect(text).toHaveTextContent('Copiez le texte et adaptez-le.');
    expect(text).toHaveTextContent('Un test d’abord.');
    expect(within(text).queryByRole('button', { name: 'Tout télécharger' })).toBeNull();
    single.unmount();

    mockApi({ [GET]: () => jsonResponse(setup({ source: 'text', files: [], file_count: 0 })) });
    await renderApp(PAGE);
    const steps = await take();
    expect(steps).toHaveTextContent('1. Je décris la tâche');
    expect(within(steps).queryByRole('button', { name: 'Tout télécharger' })).toBeNull();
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

  describe('edited by its author', () => {
    const path = `PATCH /setups/${setupId}`;
    const field = (label: RegExp) =>
      screen.getByLabelText<HTMLInputElement>(label, { selector: 'input, textarea' });
    const save = () => user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    async function rewrite(element: HTMLElement, text: string) {
      await user.clear(element);
      if (text) await user.paste(text);
    }
    /** Opens the form on a setup of `awa`; the server answers with `answer`. */
    async function edit(mine = own(), answer: () => Response = () => jsonResponse(mine)) {
      const fetchMock = member({ [GET]: () => jsonResponse(mine), [path]: answer });
      const view = await renderApp(PAGE);
      await user.click(await screen.findByRole('button', { name: 'Modifier' }));
      const sent = async () => {
        await waitFor(() => {
          expect(callsTo(fetchMock, path).length).toBeGreaterThan(0);
        });
        return (await callsTo(fetchMock, path).at(-1)?.json()) as Record<string, unknown>;
      };
      return { ...view, fetchMock, sent };
    }

    it('is offered to nobody else', async () => {
      member({ [GET]: () => jsonResponse(setup()) });
      await renderApp(PAGE);
      expect(await screen.findByRole('button', { name: 'Signaler' })).toBeVisible();
      expect(screen.queryByRole('button', { name: 'Modifier' })).toBeNull();
    });

    it('starts from what is published, and leaves the files alone', async () => {
      const after = own();
      after.title = 'Un titre tout à fait corrigé';
      const { sent } = await edit(own(), () => jsonResponse(after));
      const heading = screen.getByRole('heading', { name: 'Modifier ma façon de travailler' });
      expect(heading.closest('[tabindex="-1"]')).toHaveFocus();
      expect(field(/En une ligne/)).toHaveValue('Un agent relit, une personne décide');
      expect(field(/Comment ça se passe/)).toHaveValue('Je décris la tâche\nJe relis');
      expect(screen.getByRole('button', { name: 'Dossier ou zip' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(screen.getByText(/^3 fichiers publiés/)).toBeVisible();
      expect(screen.getByText('skills/review/SKILL.md')).toBeVisible();
      await rewrite(field(/En une ligne/), after.title);
      await rewrite(field(/Ce qui a cassé/), '');
      await save();
      expect(await sent()).toEqual({
        title: after.title,
        summary: 'Chaque changement passe par deux lectures avant de partir.',
        professions: ['data', 'ai'],
        tools: ['Claude Code', 'Jupyter'],
        steps: ['Je décris la tâche', 'Je relis'],
        lesson: null,
        source: 'files',
        cover: null,
      });
      expect(await screen.findByRole('heading', { level: 1, name: after.title })).toBeVisible();
      expect(screen.getByRole('button', { name: 'Modifier' })).toHaveFocus();
    });

    it('replaces the files once a folder is chosen', async () => {
      const { sent } = await edit();
      await user.upload(screen.getByTestId('setups-folder'), [
        Object.defineProperty(new File(['Rules'], 'AGENTS.md'), 'webkitRelativePath', {
          value: 'moi/AGENTS.md',
        }),
      ]);
      expect(await screen.findByText('1 fichier gardé')).toBeVisible();
      expect(screen.queryByText(/fichiers publiés/)).toBeNull();
      await save();
      expect((await sent()).files).toEqual([{ path: 'AGENTS.md', content: 'Rules' }]);
    });

    it('sends the text only when it changed, and removes the link of another source', async () => {
      const files = [{ path: 'AGENTS.md', kind: 'rules' as const, content: 'Relis. ' }];
      const text = { ...own(), source: 'text' as const, files, file_count: 1 };
      const first = await edit(text);
      expect(field(/Une règle ou une skill/)).toHaveValue('Relis. ');
      await save();
      expect(await first.sent()).not.toHaveProperty('text');
      first.unmount();

      const link = { ...own(), source: 'github' as const, files: [], file_count: 0 };
      const { sent } = await edit({ ...link, github_url: 'https://github.com/nom/depot' });
      expect(field(/Lien du dépôt/)).toHaveValue('https://github.com/nom/depot');
      await user.click(screen.getByRole('button', { name: 'Texte' }));
      await rewrite(field(/Une règle ou une skill/), 'Un test d’abord.');
      await save();
      expect(await sent()).toMatchObject({
        source: 'text',
        text: 'Un test d’abord.',
        github_url: null,
      });
    });

    it('chooses a cover in place of the beads, and takes it back', async () => {
      const { container, sent } = await edit();
      expect(container.querySelector('.cover-preview .setups-beads')).not.toBeNull();
      await user.click(screen.getByRole('button', { name: 'Changer' }));
      await user.click(screen.getByRole('button', { name: 'Tissu 2' }));
      expect(container.querySelector('.cover-preview .setups-beads')).toBeNull();
      await save();
      expect((await sent()).cover).toEqual({ variant: 1 });
    });

    it('keeps the draft after a refusal, and nothing is sent by « Annuler »', async () => {
      const { fetchMock } = await edit(own(), () =>
        problemResponse(422, 'VALIDATION_ERROR', {
          violations: [{ field: '/title', code: 'invalid_value' }],
        }),
      );
      await rewrite(field(/En une ligne/), 'Un titre que le site refuse');
      await save();
      await waitFor(() => {
        expect(field(/En une ligne/)).toHaveFocus();
      });
      expect(field(/En une ligne/)).toHaveValue('Un titre que le site refuse');
      await user.click(screen.getByRole('button', { name: 'Annuler' }));
      expect(await screen.findByRole('heading', title)).toBeVisible();
      expect(callsTo(fetchMock, path)).toHaveLength(1);
    });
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
