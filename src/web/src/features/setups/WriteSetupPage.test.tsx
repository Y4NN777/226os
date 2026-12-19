import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { callsTo, memberSession, mockApi, problemResponse } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import { fillTags } from '../../test/tags';
import { findVisibleText, getVisibleText } from '../../test/visibleText';
import { member, setup, setupId } from './testFixtures';
import { makeZip } from './testZip';

const PAGE = '/connect/partager';
const key = `ghp_${'a1B2'.repeat(6)}`;
const user = userEvent.setup({ delay: null });
/** By label and by text: a query by role and name over the whole page takes about a second each. */
const field = (label: RegExp) => screen.getByLabelText(label, { selector: 'input, textarea' });
const publish = () => user.click(screen.getByText('Publier sur mon profil'));

async function fill(element: HTMLElement, text: string) {
  await user.click(element);
  await user.paste(text);
}

/** Every field but the source. */
async function fillRest() {
  await fill(field(/En une ligne/), 'Mes notebooks relus par un agent');
  await fill(field(/Ce que ça change pour vous/), 'Moins d’erreurs avant chaque envoi.');
  await fillTags(field(/^Outils/), 'Cursor, Mon outil');
  await fillTags(field(/^Métiers/), 'Données');
}

async function choose(testId: string, files: File[]) {
  await user.upload(screen.getByTestId(testId), files);
}

const inFolder = (path: string, content: string) =>
  Object.defineProperty(new File([content], path.split('/').at(-1) ?? ''), 'webkitRelativePath', {
    value: path,
  });

beforeEach(() => {
  setLanguages(['fr-FR']);
});

describe('writing a setup', () => {
  it('sends a visitor to sign in and back, and still shows the known bases', async () => {
    mockApi();
    await renderApp(PAGE);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ma façon de travailler' }),
    ).toBeVisible();
    const state = getVisibleText('Connectez-vous pour montrer votre façon de travailler');
    expect(
      within(state.closest('.ui-state') as HTMLElement).getByRole('link', { name: 'Se connecter' }),
    ).toHaveAttribute('href', '/connexion?next=%2Fconnect%2Fpartager');
    const bases = screen.getByRole('region', { name: 'Pour partir d’une base connue' });
    expect(within(bases).getAllByRole('listitem')).toHaveLength(8);
    expect(within(bases).getByRole('link', { name: /^anthropics\/skills/ })).toHaveAttribute(
      'href',
      'https://github.com/anthropics/skills',
    );
    expect(bases).not.toHaveTextContent(/étoiles|\d{3}/);
  });

  it('asks a member to confirm their address first', async () => {
    mockApi({
      'GET /auth/session': () =>
        jsonResponse({ ...memberSession, user: { ...memberSession.user, email_verified: false } }),
    });
    await renderApp(PAGE);
    expect(await screen.findByRole('link', { name: 'Confirmer mon adresse' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Publier sur mon profil' })).toBeNull();
  });

  it('shows every problem at once, focuses the first field and sends nothing', async () => {
    const fetchMock = member();
    await renderApp(PAGE);
    await screen.findByRole('button', { name: 'Publier sur mon profil' });
    expect(field(/Lien du dépôt/)).not.toHaveAttribute('aria-invalid', 'true');
    await publish();
    await waitFor(() => {
      expect(field(/Lien du dépôt/)).toHaveFocus();
    });
    expect(field(/Lien du dépôt/)).toHaveAttribute('aria-invalid', 'true');
    expect(field(/En une ligne/)).toHaveAttribute('aria-invalid', 'true');
    expect(callsTo(fetchMock, 'POST /setups')).toHaveLength(0);
  });

  it('points out a key as soon as it is typed', async () => {
    const fetchMock = member();
    await renderApp(PAGE);
    await fill(await screen.findByLabelText(/Ce qui a cassé/), `oups ${key}`);
    expect(
      await findVisibleText('On dirait une clé ou un mot de passe. Retirez-le avant de publier.'),
    ).toBeVisible();
    await fill(field(/Lien du dépôt/), 'https://github.com/nom/depot');
    await fillRest();
    await publish();
    expect(callsTo(fetchMock, 'POST /setups')).toHaveLength(0);
  });

  it('keeps the draft after a network failure, then publishes it once', async () => {
    let isDown = true;
    const fetchMock = member({
      'POST /setups': () => {
        if (isDown) throw new TypeError('offline');
        return jsonResponse(setup(), { status: 201 });
      },
      [`GET /setups/${setupId}`]: () => jsonResponse(setup()),
    });
    const { router } = await renderApp(PAGE);
    await fill(await screen.findByLabelText(/Lien du dépôt/), 'https://github.com/nom/depot/');
    await fillRest();
    await fill(field(/Comment ça se passe/), 'Je décris\nJe relis');
    await publish();
    expect(await findVisibleText('Rien n’est perdu, mais rien n’est publié')).toBeVisible();
    expect(field(/En une ligne/)).toHaveValue('Mes notebooks relus par un agent');
    isDown = false;
    await publish();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/connect/facons/${setupId}`);
    });
    const calls = callsTo(fetchMock, 'POST /setups');
    expect(calls).toHaveLength(2);
    // The same key: a first try that did reach the server is not published twice.
    expect(calls[0]?.headers.get('Idempotency-Key')).toBe(calls[1]?.headers.get('Idempotency-Key'));
    expect(await calls[1]?.json()).toEqual({
      title: 'Mes notebooks relus par un agent',
      summary: 'Moins d’erreurs avant chaque envoi.',
      professions: ['data'],
      tools: ['Cursor', 'Mon outil'],
      steps: ['Je décris', 'Je relis'],
      source: 'github',
      github_url: 'https://github.com/nom/depot',
    });
  });

  it('shows what a folder gives and what stays out before anything is sent', async () => {
    const fetchMock = member();
    await renderApp(PAGE);
    await user.click(await screen.findByText('Dossier ou zip'));
    await publish();
    expect(screen.getByText('Choisissez un dossier ou un zip.')).toBeVisible();
    expect(screen.getByRole('group', { name: 'Dossier ou zip' })).toHaveFocus();
    await choose('setups-folder', [
      inFolder('moi/AGENTS.md', 'Rules'),
      inFolder('moi/skills/a/SKILL.md', 'Skill'),
      inFolder('moi/.env', 'A=1'),
      inFolder('moi/notes.md', key),
    ]);
    expect(await screen.findByText('2 fichiers gardés')).toBeVisible();
    expect(screen.getByText('skills/a/SKILL.md')).toBeVisible();
    expect(screen.getByRole('heading', { name: '2 écartés' })).toBeVisible();
    expect(screen.getByText('.env (fichier privé ou inutile)')).toBeVisible();
    expect(screen.getByText('notes.md (contient une clé ou un mot de passe)')).toBeVisible();
    expect(screen.queryByText('Choisissez un dossier ou un zip.')).toBeNull();
    expect(callsTo(fetchMock, 'POST /setups')).toHaveLength(0);
  });

  it('refuses a hostile zip as a whole, and says when nothing is left', async () => {
    member();
    await renderApp(PAGE);
    await user.click(await screen.findByText('Dossier ou zip'));
    await choose('setups-zip', [
      new File([makeZip([{ name: '../evil.md', data: 'x' }])], 'evil.zip'),
    ]);
    expect(await screen.findByText(/Ce zip veut écrire hors de son dossier/)).toBeVisible();
    await choose('setups-zip', [new File([makeZip([{ name: '.env', data: 'A=1' }])], 'a.zip')]);
    expect(await screen.findByText('Aucun fichier à partager ici.')).toBeVisible();
    expect(screen.getByText('.env (fichier privé ou inutile)')).toBeVisible();
  });

  it('names the files the server refuses, and publishes without them in two clicks', async () => {
    const fetchMock = member({
      'POST /setups': async (request) => {
        const body = (await request.clone().json()) as { files: { path: string }[] };
        const at = body.files.findIndex(({ path }) => path === 'notes.md');
        return at < 0
          ? jsonResponse(setup(), { status: 201 })
          : problemResponse(422, 'VALIDATION_ERROR', {
              violations: [{ field: `/files/${String(at)}/content`, code: 'invalid_value' }],
            });
      },
      [`GET /setups/${setupId}`]: () => jsonResponse(setup()),
    });
    const { router } = await renderApp(PAGE);
    await user.click(await screen.findByText('Dossier ou zip'));
    await choose('setups-zip', [
      new File(
        [
          makeZip([
            { name: 'AGENTS.md', data: 'Rules' },
            { name: 'notes.md', data: 'Notes' },
          ]),
        ],
        'a.zip',
      ),
    ]);
    await screen.findByText('2 fichiers gardés');
    await fillRest();
    await publish();
    expect(await screen.findByText('Le site refuse : notes.md')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Écarter ce que le site refuse' }));
    expect(screen.getByText('notes.md (refusé par le site)')).toBeVisible();
    await publish();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/connect/facons/${setupId}`);
    });
    expect(await callsTo(fetchMock, 'POST /setups')[1]?.json()).toMatchObject({
      source: 'files',
      files: [{ path: 'AGENTS.md', content: 'Rules' }],
    });
  });

  it('sends the cover chosen for it', async () => {
    const fetchMock = member({ 'POST /setups': () => jsonResponse(setup(), { status: 201 }) });
    await renderApp(PAGE);
    await fill(await screen.findByLabelText(/Lien du dépôt/), 'https://github.com/nom/depot');
    await fillRest();
    await user.click(screen.getByText('Changer'));
    await user.click(screen.getByLabelText('Tissu 3'));
    await user.click(screen.getByLabelText('Sécurité'));
    await publish();
    await waitFor(() => {
      expect(callsTo(fetchMock, 'POST /setups')).toHaveLength(1);
    });
    expect(await callsTo(fetchMock, 'POST /setups')[0]?.json()).toMatchObject({
      cover: { variant: 2, family: 'security' },
    });
  });

  it('says why when the member already has ten', async () => {
    member({ 'POST /setups': () => problemResponse(409, 'STATE_CONFLICT') });
    await renderApp(PAGE);
    await fill(await screen.findByLabelText(/Lien du dépôt/), 'https://github.com/nom/depot');
    await fillRest();
    await publish();
    expect(await findVisibleText(/^Dix au plus par personne/)).toBeVisible();
  });

  it('writes a refusal of the server on its field', async () => {
    member({
      'POST /setups': () =>
        problemResponse(422, 'VALIDATION_ERROR', {
          violations: [{ field: '/summary', code: 'invalid_value' }],
        }),
    });
    await renderApp(PAGE);
    await fill(await screen.findByLabelText(/Lien du dépôt/), 'https://github.com/nom/depot');
    await fillRest();
    await publish();
    await waitFor(() => {
      expect(field(/Ce que ça change pour vous/)).toHaveFocus();
    });
    expect(
      await findVisibleText('Le site refuse ce texte. Cherchez-y une clé ou un mot de passe.'),
    ).toBeVisible();
  });
});
