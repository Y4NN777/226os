import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { components } from '../../api/schema';
import { callsTo, memberAccount, memberSession, mockApi, problemResponse } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import { selectOption } from '../../test/select';
import { fillTags } from '../../test/tags';

type MyProfile = components['schemas']['MyProfile'];

const empty: MyProfile = {
  username: 'awa',
  display_name: 'Awa Traoré',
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
  checklist_missing: ['bio', 'country', 'languages', 'skills', 'intent', 'github'],
};

/** Opens « Profil public » and the form of one row. */
async function open(row: string, profile: Partial<MyProfile> = {}, patch?: () => Response) {
  let stored: MyProfile = { ...empty, ...profile };
  const fetchMock = mockApi({
    'GET /auth/session': () => jsonResponse(memberSession),
    'GET /me': () => jsonResponse({ account: memberAccount, profile: stored }),
    'PATCH /me/profile': async (request: Request) => {
      if (patch) return patch();
      stored = { ...stored, ...((await request.clone().json()) as Partial<MyProfile>) };
      return jsonResponse(stored);
    },
  });
  const user = userEvent.setup({ delay: null });
  await renderApp('/parametres#profil');
  await user.click(await screen.findByRole('button', { name: row }));
  const sent = () =>
    Promise.all(
      callsTo(fetchMock, 'PATCH /me/profile').map(
        (request) => request.clone().json() as Promise<unknown>,
      ),
    );
  return { user, fetchMock, sent };
}

describe('the rows of the public profile', () => {
  it('saves the introduction alone, with the CSRF token', async () => {
    setLanguages(['fr-FR']);
    const { user, fetchMock, sent } = await open('Ajouter\u00A0: Présentation');
    await user.type(screen.getByRole('textbox', { name: /Présentation/ }), 'Développeuse.');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Développeuse.')).toBeVisible();
    expect(await sent()).toEqual([{ bio: 'Développeuse.' }]);
    const [request] = callsTo(fetchMock, 'PATCH /me/profile');
    expect(request?.headers.get('X-CSRF-Token')).toBeTruthy();
  });

  it('saves the country as its code and shows its name', async () => {
    setLanguages(['fr-FR']);
    const { user, sent } = await open('Ajouter\u00A0: Pays');
    await selectOption(screen.getByRole('button', { name: /^Pays/ }), 'Burkina Faso');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('button', { name: 'Modifier\u00A0: Pays' })).toBeVisible();
    expect(screen.getByText('Burkina Faso')).toBeVisible();
    expect(await sent()).toEqual([{ country: 'BF' }]);
  });

  it('saves languages chosen by name as codes', async () => {
    setLanguages(['fr-FR']);
    const { user, sent } = await open('Ajouter\u00A0: Langues parlées');
    await fillTags(screen.getByRole('combobox', { name: /Langues parlées/ }), 'français, moore');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('français, moré')).toBeVisible();
    expect(await sent()).toEqual([{ languages: ['fr', 'mos'] }]);
  });

  it('saves skills as tags, without losing the ones already there', async () => {
    setLanguages(['fr-FR']);
    const { user, sent } = await open('Modifier\u00A0: Compétences', { skills: ['go'] });
    await fillTags(
      screen.getByRole('combobox', { name: /Compétences/ }),
      'Mobile Money, Agents IA',
    );
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(async () => {
      expect(await sent()).toEqual([{ skills: ['go', 'mobile-money', 'agents'] }]);
    });
  });

  it('empties a field on request', async () => {
    setLanguages(['fr-FR']);
    const { user, sent } = await open('Modifier\u00A0: Présentation', { bio: 'Bonjour' });
    await user.click(screen.getByRole('button', { name: 'Retirer Présentation' }));
    expect(
      await screen.findByRole('button', { name: 'Ajouter\u00A0: Présentation' }),
    ).toBeVisible();
    expect(await sent()).toEqual([{ bio: null }]);
  });

  it('refuses an unknown language before sending anything', async () => {
    setLanguages(['fr-FR']);
    const { user, sent } = await open('Ajouter\u00A0: Langues parlées');
    await fillTags(screen.getByRole('combobox', { name: /Langues parlées/ }), 'klingon');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText(/Choisissez de 1 à 10 langues/)).toBeVisible();
    expect(await sent()).toEqual([]);
  });

  it('puts a refusal of the server on the field, and keeps what was typed', async () => {
    setLanguages(['fr-FR']);
    const { user } = await open('Ajouter\u00A0: Présentation', {}, () =>
      problemResponse(422, 'VALIDATION_ERROR', {
        violations: [{ field: '/bio', code: 'too_long' }],
      }),
    );
    const field = screen.getByRole('textbox', { name: /Présentation/ });
    await user.type(field, 'Bonjour');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => {
      expect(field).toBeInvalid();
    });
    expect(field).toHaveValue('Bonjour');
  });

  it('explains that the e-mail must be confirmed first', async () => {
    setLanguages(['fr-FR']);
    const { user } = await open('Ajouter\u00A0: Présentation', {}, () =>
      problemResponse(403, 'EMAIL_NOT_VERIFIED'),
    );
    await user.type(screen.getByRole('textbox', { name: /Présentation/ }), 'Bonjour');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(
      await screen.findByText('Confirmez d’abord votre adresse e-mail.', { exact: false }),
    ).toBeVisible();
  });

  it.each([
    ['fr-FR', 'Ajouter\u00A0: GitHub', /Votre photo de profil vient de votre compte GitHub/],
    ['en-US', 'Add: GitHub', /Your profile photo comes from your GitHub account/],
  ])('says in %s that the photo comes from GitHub', async (language, row, words) => {
    setLanguages([language]);
    await open(row);
    expect(screen.getByText(words)).toBeVisible();
  });
});
