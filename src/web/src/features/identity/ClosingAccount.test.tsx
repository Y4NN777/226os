import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { callsTo, memberSession, mockApi, problemResponse, type Routes } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';

const SIGN_IN = 'POST /auth/sign-in';
const CANCEL = 'POST /auth/deletion/cancel';
const body = { email: 'awa@example.org', password: 'a long passphrase' };

/** Signs in to an account that is closing; `kept` turns the next sign-in into a success. */
async function signInClosing(routes: Routes = {}, language = 'fr-FR') {
  setLanguages([language]);
  let kept = false;
  const fetchMock = mockApi({
    [SIGN_IN]: () => (kept ? jsonResponse(memberSession) : problemResponse(403, 'ACCOUNT_CLOSING')),
    [CANCEL]: () => {
      kept = true;
      return new Response(null, { status: 204 });
    },
    ...routes,
  });
  const { router } = await renderApp('/connexion?next=%2Fparametres');
  const user = userEvent.setup({ delay: null });
  const french = language === 'fr-FR';
  await user.type(
    await screen.findByLabelText(french ? 'Adresse e-mail' : 'Email address'),
    body.email,
  );
  await user.type(screen.getByLabelText(french ? 'Mot de passe' : 'Password'), body.password);
  await user.click(screen.getByRole('button', { name: french ? 'Se connecter' : 'Sign in' }));
  return { fetchMock, router, user };
}

describe('signing in to an account that is closing', () => {
  it('explains, offers to keep the account, and does nothing by itself', async () => {
    const { fetchMock } = await signInClosing();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Votre compte va être supprimé' }),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Garder mon compte' })).toBeVisible();
    expect(callsTo(fetchMock, CANCEL)).toHaveLength(0);
    // The password is in memory only: not in a field, the address or the storage.
    expect(screen.queryByLabelText('Mot de passe')).toBeNull();
    expect(document.body.innerHTML).not.toContain(body.password);
    for (const storage of [localStorage, sessionStorage]) {
      expect(JSON.stringify(Object.entries(storage))).not.toContain(body.password);
    }
  });

  it('keeps the account on request, then signs in and goes on', async () => {
    const { fetchMock, router, user } = await signInClosing();
    await user.click(await screen.findByRole('button', { name: 'Garder mon compte' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/parametres');
    });
    const [cancel] = callsTo(fetchMock, CANCEL);
    expect(await cancel?.clone().json()).toEqual(body);
    expect(cancel?.headers.get('X-CSRF-Token')).toBeTruthy();
    expect(callsTo(fetchMock, SIGN_IN)).toHaveLength(2);
  });

  it('leaves the deletion alone and forgets the password on « Laisser supprimer »', async () => {
    const { fetchMock, user } = await signInClosing();
    await user.click(await screen.findByRole('button', { name: 'Laisser supprimer' }));
    expect(await screen.findByLabelText('Mot de passe')).toHaveValue('');
    expect(callsTo(fetchMock, CANCEL)).toHaveLength(0);
  });

  it('says when the account can no longer be kept', async () => {
    const { user } = await signInClosing({
      [CANCEL]: () => problemResponse(401, 'INVALID_CREDENTIALS'),
    });
    await user.click(await screen.findByRole('button', { name: 'Garder mon compte' }));
    expect(await screen.findByText(/n’a pas pu être gardé/)).toBeVisible();
    expect(screen.getByLabelText('Mot de passe')).toHaveValue('');
  });

  it('keeps the offer after a failure that may pass', async () => {
    const { user } = await signInClosing({
      [CANCEL]: () => problemResponse(429, 'RATE_LIMITED', { retryAfter: 30 }),
    });
    await user.click(await screen.findByRole('button', { name: 'Garder mon compte' }));
    expect(await screen.findByText(/Réessayez dans 30/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Garder mon compte' })).toBeEnabled();
  });

  it('speaks English too', async () => {
    await signInClosing({}, 'en-US');
    expect(await screen.findByRole('button', { name: 'Keep my account' })).toBeVisible();
  });
});
