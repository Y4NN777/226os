import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { components } from '../../api/schema';
import {
  anonymousSession,
  callsTo,
  memberAccount,
  memberSession,
  mockApi,
  problemResponse,
  type Routes,
} from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';

type AccountExport = components['schemas']['AccountExport'];

const profile: components['schemas']['MyProfile'] = {
  username: 'awa',
  display_name: 'awa',
  intent: null,
  skills: [],
  country: null,
  languages: [],
  github: null,
  portfolio_url: null,
  bio: null,
  open_to_collab: false,
  field_visibility: {},
  profile_visibility: 'public',
  checklist_missing: [],
};

const EXPORT = 'GET /me/export';
const DELETE = 'POST /me/deletion';

const data = (complete = true) =>
  ({
    exported_at: '2026-12-19T10:00:00Z',
    account: memberAccount,
    entries: [],
    complete,
  }) as Partial<AccountExport>;

async function open(routes: Routes = {}, language = 'fr-FR') {
  setLanguages([language]);
  let closed = false;
  const fetchMock = mockApi({
    'GET /auth/session': () => jsonResponse(closed ? anonymousSession : memberSession),
    'GET /me': () => jsonResponse({ account: memberAccount, profile, account_deletion_open: true }),
    ...routes,
    ...(routes[DELETE]
      ? {
          [DELETE]: async (request: Request) => {
            const response = await (routes[DELETE] as (r: Request) => Promise<Response> | Response)(
              request,
            );
            closed = response.ok;
            return response;
          },
        }
      : {}),
  });
  await renderApp('/parametres#donnees');
  const region = within(await screen.findByRole('region', { name: /^(Données|Data)$/ }));
  await region.findByRole('button', { name: /^(Télécharger|Download)/ });
  const user = userEvent.setup({ delay: null });
  if (!routes['GET /me']) {
    // The form waits behind its row.
    await user.click(await region.findByRole('button', { name: /^(Supprimer|Delete)\s?: / }));
    await region.findByLabelText(/^(Mot de passe|Password)$/);
  }
  return { region, fetchMock, user };
}

/** What the browser is asked to save. jsdom has no object URLs. */
function stubDownload() {
  const saved: { name: string; blob: Blob }[] = [];
  let last: Blob | undefined;
  vi.stubGlobal(
    'URL',
    Object.assign(URL, {
      createObjectURL: (blob: Blob) => {
        last = blob;
        return 'blob:test';
      },
      revokeObjectURL: vi.fn(),
    }),
  );
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    if (last) saved.push({ name: this.download, blob: last });
  });
  return saved;
}

describe('downloading one’s data', () => {
  it('saves a JSON file and says what it holds', async () => {
    const saved = stubDownload();
    const { region, user } = await open({ [EXPORT]: () => jsonResponse(data()) });
    expect(region.getByText(/votre compte, votre profil et ce que vous avez écrit/)).toBeVisible();
    await user.click(region.getByRole('button', { name: 'Télécharger' }));
    expect(await region.findByText(/Fichier enregistré/)).toBeInTheDocument();
    expect(saved).toHaveLength(1);
    expect(saved[0]?.name).toMatch(/^open-stack-\d{4}-\d{2}-\d{2}\.json$/);
    expect(saved[0]?.blob.type).toBe('application/json');
    expect(region.queryByText(/n’est pas complet/)).toBeNull();
  });

  it('says when the file is not complete', async () => {
    stubDownload();
    const { region, user } = await open({ [EXPORT]: () => jsonResponse(data(false)) });
    await user.click(region.getByRole('button', { name: 'Télécharger' }));
    expect(await region.findByText(/n’est pas complet/)).toBeInTheDocument();
  });

  it('explains the limit of three files an hour and saves nothing', async () => {
    const saved = stubDownload();
    const { region, user } = await open({
      [EXPORT]: () => problemResponse(429, 'RATE_LIMITED', { retryAfter: 2400 }),
    });
    await user.click(region.getByRole('button', { name: 'Télécharger' }));
    expect(await region.findByText(/Trois téléchargements par heure/)).toBeVisible();
    expect(saved).toHaveLength(0);
  });

  it('explains any other failure', async () => {
    stubDownload();
    const { region, user } = await open({
      [EXPORT]: () => problemResponse(500, 'INTERNAL_ERROR'),
    });
    await user.click(region.getByRole('button', { name: 'Télécharger' }));
    expect(await region.findByText('Une erreur est survenue. Réessayez.')).toBeVisible();
  });
});

describe('deleting one’s account', () => {
  beforeEach(() => {
    setLanguages(['fr-FR']);
  });

  it('comes after the download and says plainly what happens', async () => {
    const { region } = await open();
    const buttons = region.getAllByRole('button').map((button) => button.textContent);
    expect(buttons.indexOf('Télécharger')).toBeLessThan(buttons.indexOf('Supprimer'));
    for (const words of [
      /Tout de suite/,
      /Pendant 14 jours/,
      /Membre supprimé/,
      /l’adresse de son dépôt/,
      /Passez-le d’abord en privé/,
      /sauvegardes/,
    ]) {
      expect(region.getByText(words)).toBeVisible();
    }
    expect(region.getByLabelText('Mot de passe')).toHaveValue('');
  });

  it('asks for the password before sending anything', async () => {
    const { region, user, fetchMock } = await open();
    await user.click(region.getByRole('button', { name: 'Supprimer mon compte' }));
    expect(await region.findAllByText('Saisissez votre mot de passe.')).not.toHaveLength(0);
    expect(callsTo(fetchMock, DELETE)).toHaveLength(0);
  });

  it('gives the date, then signs out', async () => {
    let sent: unknown;
    const { region, user, fetchMock } = await open({
      [DELETE]: (request: Request) => {
        void request
          .clone()
          .json()
          .then((body: unknown) => (sent = body));
        return jsonResponse({ erase_after: '2027-01-02T10:00:00Z' }, { status: 202 });
      },
    });
    await user.type(region.getByLabelText('Mot de passe'), 'a long passphrase');
    await user.click(region.getByRole('button', { name: 'Supprimer mon compte' }));
    expect(await region.findByText(/2 janvier 2027/)).toBeVisible();
    expect(region.getByText(/connectez-vous avant cette date/i)).toBeVisible();
    expect(sent).toEqual({ password: 'a long passphrase' });
    expect(callsTo(fetchMock, DELETE)[0]?.headers.get('X-CSRF-Token')).toBe('csrf-member');
    // The header follows: the visitor's entries are back, the form and the password are gone.
    expect(await screen.findByRole('link', { name: 'Se connecter' })).toBeInTheDocument();
    expect(region.queryByLabelText('Mot de passe')).toBeNull();
    expect(region.getByText(/2 janvier 2027/)).toBeVisible();
  });

  it('says that the password is wrong and stays signed in', async () => {
    const { region, user } = await open({
      [DELETE]: () =>
        problemResponse(422, 'VALIDATION_ERROR', {
          violations: [{ field: '/password', code: 'invalid_value' }],
        }),
    });
    await user.type(region.getByLabelText('Mot de passe'), 'wrong');
    await user.click(region.getByRole('button', { name: 'Supprimer mon compte' }));
    await waitFor(() => {
      expect(region.getAllByText('Mot de passe incorrect.')).not.toHaveLength(0);
    });
    expect(region.getByLabelText('Mot de passe')).toBeInvalid();
    expect(screen.queryByRole('link', { name: 'Se connecter' })).toBeNull();
  });

  it('never pretends where deletion is switched off', async () => {
    const { region, user } = await open({
      [DELETE]: () => problemResponse(503, 'SERVICE_UNAVAILABLE'),
    });
    await user.type(region.getByLabelText('Mot de passe'), 'a long passphrase');
    await user.click(region.getByRole('button', { name: 'Supprimer mon compte' }));
    expect(await region.findByText(/n’est pas encore ouverte/)).toBeVisible();
    expect(region.getByText(/Rien n’a été supprimé/)).toBeVisible();
    expect(region.getByRole('link', { name: 'Comment joindre l’équipe' })).toHaveAttribute(
      'href',
      '/aide',
    );
    expect(region.queryByRole('button', { name: 'Supprimer mon compte' })).toBeNull();
  });

  it('asks for no password where the server says that deletion is not open', async () => {
    const { region, fetchMock } = await open({
      'GET /me': () =>
        jsonResponse({ account: memberAccount, profile, account_deletion_open: false }),
    });
    expect(await region.findByText(/n’est pas encore ouverte/)).toBeVisible();
    expect(region.getByRole('link', { name: 'Comment joindre l’équipe' })).toHaveAttribute(
      'href',
      '/aide',
    );
    expect(region.queryByLabelText('Mot de passe')).toBeNull();
    expect(region.queryByRole('button', { name: 'Supprimer mon compte' })).toBeNull();
    expect(callsTo(fetchMock, DELETE)).toHaveLength(0);
    // The download does not depend on it.
    expect(region.getByRole('button', { name: 'Télécharger' })).toBeEnabled();
  });

  it('explains when that state cannot be read, and asks for no password', async () => {
    const { region } = await open({ 'GET /me': () => problemResponse(500, 'INTERNAL_ERROR') });
    expect(await region.findByText('Une erreur est survenue. Réessayez.')).toBeVisible();
    expect(region.queryByLabelText('Mot de passe')).toBeNull();
  });

  it('explains the limit of tries', async () => {
    const { region, user } = await open({
      [DELETE]: () => problemResponse(429, 'RATE_LIMITED', { retryAfter: 60 }),
    });
    await user.type(region.getByLabelText('Mot de passe'), 'wrong');
    await user.click(region.getByRole('button', { name: 'Supprimer mon compte' }));
    expect(await region.findByText(/Réessayez dans 60/)).toBeVisible();
  });

  it('speaks English too', async () => {
    const { region } = await open({}, 'en-US');
    expect(region.getByText(/Deleted member/)).toBeVisible();
    expect(region.getByRole('button', { name: 'Delete my account' })).toBeInTheDocument();
  });

  it('asks an anonymous visitor to sign in', async () => {
    mockApi();
    await renderApp('/parametres#donnees');
    const region = within(await screen.findByRole('region', { name: 'Données' }));
    expect(await region.findByRole('link', { name: /^Connectez-vous/ })).toHaveAttribute(
      'href',
      '/connexion?next=%2Fparametres',
    );
  });
});
